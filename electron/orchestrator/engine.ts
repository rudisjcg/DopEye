import crypto from 'node:crypto';
import type {
  AgentActivityEntry,
  Artifact,
  BrainLookupEvent,
  EffortLevel,
  ExecutionRequest,
  ExecutionResult,
  GenerativeUiItem,
  Mission,
  MissionStep,
  ProviderId,
  ProviderStatus,
  StreamEvent,
  TaskType,
} from '@shared/types';
import { PROVIDER_ORDER, PROVIDERS_META } from '@shared/providers-meta';
import type { SecretVault } from '../security/vault';
import type { LocalStore } from '../storage/store';
import { PROVIDER_REGISTRY } from '../providers/registry';
import type { ProviderContext } from '../providers/base';
import type { ProjectBrainService } from '../services/brain';
import type { ExtensionsService } from '../services/extensions';
import type { UsageService } from '../services/usage';
import type { BlenderMcpService } from '../services/blender';
import { redactSecrets } from '../security/redactor';

interface PlannerRawStep {
  id?: string;
  title?: string;
  description?: string;
  provider?: string;
  model?: string;
  taskType?: string;
  prompt?: string;
  dependsOn?: string[];
}

interface PlannerRawPlan {
  summary?: string;
  steps?: PlannerRawStep[];
}

const VALID_PROVIDERS = new Set<string>(PROVIDER_ORDER);
const VALID_TASK_TYPES = new Set<string>([
  'chat',
  'code',
  'plan',
  'text_to_3d',
  'image_to_3d',
  'tts',
  'sfx',
]);

function extractJsonObject(raw: string): PlannerRawPlan {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : raw.trim();
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('El coordinador no devolvió un JSON válido para el plan.');
  }
  return JSON.parse(candidate.slice(start, end + 1)) as PlannerRawPlan;
}

function extractGenerativeHtml(raw: string): string | null {
  const htmlBlock = raw.match(/```html\s*([\s\S]*?)```/i);
  if (htmlBlock?.[1]?.trim()) return htmlBlock[1].trim();
  const svgBlock = raw.match(/```svg\s*([\s\S]*?)```/i);
  if (svgBlock?.[1]?.trim()) {
    return `<!doctype html><html><body style="margin:0;background:#0b0d12;display:flex;align-items:center;justify-content:center;min-height:100vh;">${svgBlock[1].trim()}</body></html>`;
  }
  const trimmed = raw.trim();
  if (/^<!doctype html>/i.test(trimmed) || /^<html[\s>]/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function extractBlenderPythonBlocks(raw: string): string[] {
  const blocks: string[] = [];
  const rx = /```(?:blender-python|bpy)\s*([\s\S]*?)```/gi;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(raw)) !== null) {
    const code = m[1]?.trim();
    if (code) blocks.push(code);
  }
  return blocks;
}

function normalizeTaskType(provider: ProviderId, rawType?: string): TaskType {
  if (rawType && VALID_TASK_TYPES.has(rawType)) {
    const t = rawType as TaskType;
    if (PROVIDERS_META[provider].capabilities.includes(t)) return t;
  }
  if (provider === 'tripo') return 'text_to_3d';
  if (provider === 'elevenlabs') return 'tts';
  if (provider === 'codex') return 'code';
  return 'chat';
}

export class OrchestratorEngine {
  private activeCancels = new Map<string, () => void>();
  private missionActiveRuns = new Map<string, Set<string>>();

  constructor(
    private vault: SecretVault,
    private store: LocalStore,
    private brain: ProjectBrainService,
    private extensions: ExtensionsService,
    private usage: UsageService,
    private blender: BlenderMcpService,
    private broadcastStream: (event: StreamEvent) => void,
    private broadcastMission: (mission: Mission) => void,
    private broadcastActivity: (activity: AgentActivityEntry) => void,
    private broadcastGenerativeUi: (item: GenerativeUiItem) => void,
    private broadcastBrainLookup: (lookup: BrainLookupEvent) => void
  ) {}

  public createProviderContext(): ProviderContext {
    return {
      vault: this.vault,
      store: this.store,
      registerCancel: (runId, fn) => {
        this.activeCancels.set(runId, fn);
      },
      unregisterCancel: (runId) => {
        this.activeCancels.delete(runId);
      },
    };
  }

  public cancelRun(runId: string): boolean {
    const fn = this.activeCancels.get(runId);
    if (!fn) return false;
    fn();
    this.activeCancels.delete(runId);
    return true;
  }

  public cancelMission(missionId: string): boolean {
    const runs = this.missionActiveRuns.get(missionId);
    if (runs) {
      for (const runId of runs) {
        this.cancelRun(runId);
      }
      runs.clear();
    }
    const mission = this.store.getMission(missionId);
    if (mission) {
      mission.status = 'cancelled';
      for (const step of mission.steps) {
        if (step.status === 'running') {
          step.status = 'cancelled';
          step.finishedAt = new Date().toISOString();
        }
      }
      const saved = this.store.upsertMission(mission);
      this.broadcastMission(saved);
    }
    return true;
  }

  private pushActivityLog(
    activity: AgentActivityEntry,
    kind: AgentActivityEntry['logs'][number]['kind'],
    message: string
  ) {
    activity.logs.push({ time: new Date().toISOString(), kind, message });
    if (activity.logs.length > 60) activity.logs = activity.logs.slice(-60);
    this.store.upsertActivity({ ...activity });
    this.broadcastActivity({ ...activity });
  }

  private async runTrackedExecution(
    req: ExecutionRequest,
    extraOnEvent?: (ev: StreamEvent) => void
  ): Promise<ExecutionResult> {
    const adapter = PROVIDER_REGISTRY[req.provider];
    if (!adapter) throw new Error(`Proveedor desconocido: ${req.provider}`);

    const config = this.store.getProviderConfig(req.provider, this.vault);
    const runId = req.runId ?? crypto.randomUUID();
    const model = req.params?.model || config.model;
    const effort: EffortLevel = req.params?.effort || config.effort || 'medium';
    const workspaceDir = req.workspaceDir || this.store.getSettings().workspaceDir;
    const isLlm = req.provider === 'claude' || req.provider === 'antigravity' || req.provider === 'codex';

    const activity: AgentActivityEntry = {
      id: runId,
      runId,
      agentName: req.agentName || PROVIDERS_META[req.provider].name,
      role: req.agentRole || req.taskType,
      provider: req.provider,
      model,
      parentRunId: req.parentRunId,
      missionId: req.missionId,
      stepId: req.stepId,
      promptPreview: req.prompt.slice(0, 140),
      status: 'running',
      phase: 'Inicializando agente',
      startedAt: new Date().toISOString(),
      progress: 0,
      charsGenerated: 0,
      brainHits: 0,
      logs: [],
    };
    this.pushActivityLog(activity, 'info', `Iniciado con ${PROVIDERS_META[req.provider].name} (${model})`);

    // Optional Project Brain lookup for LLM tasks
    let brainContext: string | undefined;
    let brainHits = 0;
    const shouldUseBrain =
      isLlm &&
      (req.useBrain ?? this.store.getSettings().useBrainByDefault) &&
      this.extensions.isPluginEnabled('plugin-brain-context');

    if (shouldUseBrain) {
      const lookupId = crypto.randomUUID();
      activity.phase = 'Consultando Cerebro del Proyecto';
      this.broadcastBrainLookup({
        id: lookupId,
        runId,
        agentName: activity.agentName,
        provider: req.provider,
        model,
        query: req.prompt.slice(0, 120),
        phase: 'scanning',
        matchedSymbols: [],
        relevantFiles: [],
        threads: [],
        timestamp: new Date().toISOString(),
      });

      const queryRes = this.brain.queryBrain(workspaceDir, req.prompt);
      if (queryRes && (queryRes.matchedSymbols.length > 0 || queryRes.relevantFiles.length > 0)) {
        brainContext = queryRes.contextText;
        brainHits = queryRes.matchedSymbols.length;
        activity.brainHits = brainHits;
        const msg = `Cerebro consultado: ${queryRes.matchedSymbols.length} funciones/símbolos y ${queryRes.relevantFiles.length} archivos inyectados`;
        this.pushActivityLog(activity, 'brain', msg);

        this.broadcastBrainLookup({
          id: lookupId,
          runId,
          agentName: activity.agentName,
          provider: req.provider,
          model,
          query: req.prompt.slice(0, 120),
          phase: 'matched',
          matchedSymbols: queryRes.matchedSymbols.slice(0, 8).map((s) => ({
            name: s.name,
            kind: s.kind,
            filePath: s.filePath,
            line: s.line,
          })),
          relevantFiles: queryRes.relevantFiles.map((f) => f.path),
          threads: queryRes.threadSummary
            ? queryRes.threadSummary.split('\n').filter(Boolean).slice(0, 4)
            : [],
          timestamp: new Date().toISOString(),
        });

        const ev: StreamEvent = {
          runId,
          missionId: req.missionId,
          stepId: req.stepId,
          provider: req.provider,
          kind: 'brain',
          message: msg,
          timestamp: new Date().toISOString(),
        };
        this.broadcastStream(ev);
        extraOnEvent?.(ev);
      } else {
        this.broadcastBrainLookup({
          id: lookupId,
          runId,
          agentName: activity.agentName,
          provider: req.provider,
          model,
          query: req.prompt.slice(0, 120),
          phase: 'done',
          matchedSymbols: [],
          relevantFiles: [],
          threads: [],
          timestamp: new Date().toISOString(),
        });
        this.pushActivityLog(
          activity,
          'info',
          'Cerebro del proyecto no generado aún o sin coincidencias directas.'
        );
      }
    }

    // Optional Blender MCP Live Tunnel for LLM agents
    const blenderCfg = this.blender.getConfig();
    const shouldUseBlenderMcp = isLlm && (req.useBlenderMcp ?? blenderCfg.enabled);
    const blenderContext = shouldUseBlenderMcp ? this.blender.buildAgentPromptContext() : null;
    if (shouldUseBlenderMcp) {
      const bMsg = `Túnel Blender MCP inyectado (${blenderCfg.host}:${blenderCfg.port})`;
      this.pushActivityLog(activity, 'tool', bMsg);
    }

    // Compose system prompt with Skills, Plugins, Restrictions, Generative UI, Blender MCP & Brain
    const baseWithBlender = [req.systemPrompt, blenderContext].filter(Boolean).join('\n\n') || undefined;
    const rawSystemPrompt = isLlm
      ? this.extensions.composeSystemPrompt({
          baseSystemPrompt: baseWithBlender,
          skillIds: req.skillIds,
          brainContext,
          generativeUi: req.generativeUi,
        })
      : req.systemPrompt;

    // Layer 3 Security: Real-time Anti-Secret Redactor before anything leaves to an AI
    const sysRedaction = rawSystemPrompt ? redactSecrets(rawSystemPrompt) : { sanitized: rawSystemPrompt, count: 0, types: [] };
    const promptRedaction = redactSecrets(req.prompt);
    const totalRedacted = sysRedaction.count + promptRedaction.count;
    const composedSystemPrompt = sysRedaction.sanitized;
    const sanitizedPrompt = promptRedaction.sanitized;

    if (totalRedacted > 0) {
      const typesList = Array.from(new Set([...sysRedaction.types, ...promptRedaction.types])).join(', ');
      const secMsg = `[Escudo Anti-Secretos] ${totalRedacted} secreto(s) redactado(s) antes de enviar (${typesList})`;
      this.pushActivityLog(activity, 'info', secMsg);
      const secEv: StreamEvent = {
        runId,
        missionId: req.missionId,
        stepId: req.stepId,
        provider: req.provider,
        kind: 'log',
        message: secMsg,
        timestamp: new Date().toISOString(),
      };
      this.broadcastStream(secEv);
      extraOnEvent?.(secEv);
    }

    const ctx = this.createProviderContext();
    let lastDeltaBroadcast = 0;

    try {
      activity.phase = 'Ejecutando tarea';
      this.store.upsertActivity({ ...activity });
      this.broadcastActivity({ ...activity });

      const result = await adapter.execute(
        {
          ...req,
          prompt: sanitizedPrompt,
          runId,
          workspaceDir,
          systemPrompt: composedSystemPrompt,
          mcpConfigPath: shouldUseBlenderMcp ? this.blender.getMcpConfigPath() : req.mcpConfigPath,
          blenderMcp: shouldUseBlenderMcp
            ? {
                host: blenderCfg.host,
                port: blenderCfg.port,
                command: blenderCfg.mcpCommand,
                args: blenderCfg.mcpArgs,
              }
            : req.blenderMcp,
          params: { ...req.params, model, effort },
        },
        config,
        ctx,
        (event) => {
          if (event.kind === 'delta' && event.delta) {
            activity.charsGenerated += event.delta.length;
            activity.phase = 'Generando respuesta';
            const now = Date.now();
            if (now - lastDeltaBroadcast > 350) {
              lastDeltaBroadcast = now;
              this.broadcastActivity({ ...activity });
            }
          } else if (event.kind === 'tool' && event.message) {
            activity.phase = event.message;
            this.pushActivityLog(activity, 'tool', event.message);
          } else if (event.kind === 'progress') {
            if (typeof event.progress === 'number') activity.progress = event.progress;
            if (event.message) activity.phase = event.message;
            this.broadcastActivity({ ...activity });
          } else if ((event.kind === 'status' || event.kind === 'log') && event.message) {
            activity.phase = event.message;
            this.pushActivityLog(activity, 'info', event.message);
          }
          this.broadcastStream(event);
          extraOnEvent?.(event);
        }
      );

      // Auto-execute ```blender-python``` / ```bpy``` blocks through the live Blender TCP tunnel
      if (shouldUseBlenderMcp && blenderCfg.autoExecuteBlocks && result.output && req.taskType !== 'plan') {
        const bpyBlocks = extractBlenderPythonBlocks(result.output);
        if (bpyBlocks.length > 0) {
          const execSummaries: string[] = [];
          for (let i = 0; i < bpyBlocks.length; i++) {
            const label = `Blender MCP: ejecutando bloque bpy #${i + 1} en ${blenderCfg.host}:${blenderCfg.port}...`;
            this.pushActivityLog(activity, 'tool', label);
            const ev: StreamEvent = {
              runId,
              missionId: req.missionId,
              stepId: req.stepId,
              provider: req.provider,
              kind: 'tool',
              message: label,
              timestamp: new Date().toISOString(),
            };
            this.broadcastStream(ev);
            extraOnEvent?.(ev);

            const bRes = await this.blender.executePython(bpyBlocks[i]);
            if (bRes.ok) {
              const okMsg = `Bloque #${i + 1} ejecutado en Blender: ${bRes.output.slice(0, 300)}`;
              execSummaries.push(`- [OK] ${okMsg}`);
              this.pushActivityLog(activity, 'tool', okMsg);
            } else {
              const errMsg = `Bloque #${i + 1} falló en Blender: ${bRes.error || 'Error desconocido'}`;
              execSummaries.push(`- [ERROR] ${errMsg}`);
              this.pushActivityLog(activity, 'error', errMsg);
            }
          }
          const summaryFooter = `\n\n---\n### Resultado del Túnel Blender MCP\n${execSummaries.join('\n')}`;
          result.output += summaryFooter;
          const deltaEv: StreamEvent = {
            runId,
            missionId: req.missionId,
            stepId: req.stepId,
            provider: req.provider,
            kind: 'delta',
            delta: summaryFooter,
            timestamp: new Date().toISOString(),
          };
          this.broadcastStream(deltaEv);
          extraOnEvent?.(deltaEv);
        }
      }

      // Extract Generative UI HTML if present and plugin enabled
      let generatedUi: GenerativeUiItem | undefined;
      if (
        isLlm &&
        result.output &&
        (req.generativeUi || this.extensions.isPluginEnabled('plugin-genui-extractor'))
      ) {
        const html = extractGenerativeHtml(result.output);
        if (html) {
          generatedUi = {
            id: crypto.randomUUID(),
            title: req.prompt.slice(0, 56) || 'UI Generativa',
            provider: req.provider,
            model,
            prompt: req.prompt,
            html,
            createdAt: new Date().toISOString(),
          };
          this.store.addGenerativeUi(generatedUi);
          this.broadcastGenerativeUi(generatedUi);

          const uiArt: Artifact = {
            id: crypto.randomUUID(),
            type: 'ui',
            title: `UI: ${generatedUi.title}`,
            provider: req.provider,
            missionId: req.missionId,
            stepId: req.stepId,
            content: html,
            mimeType: 'text/html',
            createdAt: generatedUi.createdAt,
          };
          this.store.addArtifact(uiArt);
          result.artifacts.push(uiArt);
        }
      }

      // Persist text/code artifact if none emitted
      if (result.artifacts.length === 0 && result.output.trim()) {
        const art: Artifact = {
          id: crypto.randomUUID(),
          type: req.taskType === 'code' ? 'code' : 'text',
          title: `${PROVIDERS_META[req.provider].name}: ${req.prompt.slice(0, 56)}`,
          provider: req.provider,
          missionId: req.missionId,
          stepId: req.stepId,
          content: result.output,
          createdAt: new Date().toISOString(),
        };
        this.store.addArtifact(art);
        result.artifacts.push(art);
      }

      // Record execution into local 5h + 7d Usage Ledger
      this.usage.recordExecution({
        provider: req.provider,
        model,
        effort,
        inputTokens: result.usageTokens?.input,
        outputTokens: result.usageTokens?.output,
        chars: req.provider === 'elevenlabs' ? req.prompt.length : undefined,
      });

      activity.status = 'completed';
      activity.phase = 'Completado';
      activity.progress = 100;
      activity.finishedAt = new Date().toISOString();
      this.pushActivityLog(
        activity,
        'done',
        `Completado (${result.output.length} chars · effort: ${effort}${generatedUi ? ' + UI Generativa' : ''})`
      );

      return { ...result, model, effort, generatedUi, brainHits };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      activity.status = /cancelad/i.test(msg) ? 'cancelled' : 'failed';
      activity.phase = activity.status === 'cancelled' ? 'Cancelado' : 'Error';
      activity.finishedAt = new Date().toISOString();
      this.pushActivityLog(activity, 'error', msg);

      this.broadcastStream({
        runId,
        missionId: req.missionId,
        stepId: req.stepId,
        provider: req.provider,
        kind: 'error',
        error: msg,
        timestamp: new Date().toISOString(),
      });
      throw err;
    }
  }

  public async executeDirect(req: ExecutionRequest): Promise<ExecutionResult> {
    return this.runTrackedExecution(req);
  }

  public async delegateSubAgent(payload: {
    subAgentId: string;
    prompt: string;
    workspaceDir?: string;
    extraSkillIds?: string[];
    useBrain?: boolean;
  }): Promise<ExecutionResult> {
    const sub = this.extensions.getSubAgent(payload.subAgentId);
    if (!sub) throw new Error('Sub-agente no encontrado.');

    const mergedSkills = Array.from(
      new Set([...(sub.skillIds ?? []), ...(payload.extraSkillIds ?? [])])
    );

    const taskType: TaskType =
      sub.provider === 'tripo'
        ? 'text_to_3d'
        : sub.provider === 'elevenlabs'
          ? 'tts'
          : sub.provider === 'codex'
            ? 'code'
            : 'chat';

    return this.runTrackedExecution({
      provider: sub.provider,
      taskType,
      prompt: payload.prompt,
      systemPrompt: sub.systemPrompt,
      workspaceDir: payload.workspaceDir,
      skillIds: mergedSkills,
      useBrain: payload.useBrain ?? sub.useBrain,
      agentName: sub.name,
      agentRole: sub.role,
      generativeUi: mergedSkills.includes('skill-gen-ui'),
      params: { model: sub.model },
    });
  }

  public async planMission(
    payload: {
      goal: string;
      coordinator: ProviderId;
      coordinatorModel?: string;
      coordinatorEffort?: EffortLevel;
      workspaceDir: string;
      enabledProviders?: ProviderId[];
      skillIds?: string[];
      useBrain?: boolean;
    },
    statuses: Record<ProviderId, ProviderStatus>
  ): Promise<Mission> {
    const { goal, coordinator, workspaceDir } = payload;
    if (!PROVIDERS_META[coordinator]?.canCoordinate) {
      throw new Error('El coordinador debe ser Claude, Antigravity o Codex.');
    }

    const availableList = (payload.enabledProviders?.length ? payload.enabledProviders : PROVIDER_ORDER)
      .map((id) => {
        const meta = PROVIDERS_META[id];
        const st = statuses[id];
        const cfg = this.store.getProviderConfig(id, this.vault);
        return `- ${id} (${meta.name}, modelo activo: ${cfg.model}): ${meta.tagline} | capacidades: ${meta.capabilities.join(', ')} | estado: ${
          st?.connected ? 'CONECTADO' : 'NO CONECTADO'
        }`;
      })
      .join('\n');

    const blenderCfg = this.blender.getConfig();
    const blenderPlannerNote = blenderCfg.enabled
      ? `\nTúnel Blender MCP ACTIVO (${blenderCfg.host}:${blenderCfg.port}): los agentes Claude, Codex y Antigravity pueden editar la escena abierta en Blender directamente mediante las herramientas MCP de Blender (o bloques \`\`\`blender-python\`\`\`). Si el objetivo involucra Blender, delega los pasos de edición 3D a Claude/Codex/Antigravity indicando exactamente qué modificar en Blender.`
      : '';

    const systemPrompt = `Eres el Orquestador Central de DopEyes, una app desktop local que coordina múltiples suscripciones de IA (Claude, Antigravity, Codex, Tripo3D y ElevenLabs).
Descompón el objetivo del usuario en un plan claro y delegable entre los especialistas disponibles.

Proveedores disponibles:
${availableList}${blenderPlannerNote}

Reglas estrictas:
1. Responde ÚNICAMENTE con un objeto JSON válido (sin texto fuera del JSON).
2. Formato exacto:
{
  "summary": "Resumen breve en español de la estrategia de delegación",
  "steps": [
    {
      "id": "step-1",
      "title": "Título corto del paso",
      "description": "Qué logra este paso",
      "provider": "claude | antigravity | codex | tripo | elevenlabs",
      "taskType": "chat | code | text_to_3d | tts | sfx",
      "prompt": "Prompt listo para ejecutar directamente en ese proveedor",
      "dependsOn": []
    }
  ]
}
3. Para "tripo" (text_to_3d): prompt visual conciso en inglés (máx 60 palabras).
4. Para "elevenlabs" (tts/sfx): en tts solo el texto exacto a locutar sin markdown.
5. Entre 2 y 6 pasos. Usa {{step-1}} si un paso debe inyectar literalmente la salida de otro.`;

    const result = await this.runTrackedExecution({
      provider: coordinator,
      taskType: 'plan',
      systemPrompt,
      prompt: `Objetivo del usuario:\n${goal}\n\nGenera el plan de delegación JSON ahora.`,
      workspaceDir,
      skillIds: payload.skillIds,
      useBrain: payload.useBrain,
      agentName: `Coordinador (${PROVIDERS_META[coordinator].name})`,
      agentRole: 'Planificación Multi-IA',
      params: { model: payload.coordinatorModel, effort: payload.coordinatorEffort },
    });

    const parsed = extractJsonObject(result.output);
    const rawSteps = Array.isArray(parsed.steps) ? parsed.steps : [];
    if (rawSteps.length === 0) {
      throw new Error('El coordinador devolvió un plan vacío.');
    }

    const validIds = new Set<string>();
    const steps: MissionStep[] = rawSteps.map((s, idx) => {
      const id = s.id?.trim() || `step-${idx + 1}`;
      validIds.add(id);
      const provider: ProviderId =
        s.provider && VALID_PROVIDERS.has(s.provider) ? (s.provider as ProviderId) : coordinator;
      const provCfg = this.store.getProviderConfig(provider, this.vault);
      return {
        id,
        title: s.title?.trim() || `Paso ${idx + 1}`,
        description: s.description?.trim() || '',
        provider,
        model: s.model || provCfg.model,
        effort: payload.coordinatorEffort || provCfg.effort || 'medium',
        taskType: normalizeTaskType(provider, s.taskType),
        prompt: s.prompt?.trim() || goal,
        dependsOn: Array.isArray(s.dependsOn) ? s.dependsOn : [],
        skillIds: payload.skillIds,
        useBrain: payload.useBrain ?? true,
        status: 'pending',
        output: '',
        logs: [],
        artifacts: [],
      };
    });

    for (const step of steps) {
      step.dependsOn = step.dependsOn.filter((dep) => dep !== step.id && validIds.has(dep));
    }

    const now = new Date().toISOString();
    const mission: Mission = {
      id: crypto.randomUUID(),
      goal,
      coordinator,
      coordinatorModel: payload.coordinatorModel,
      workspaceDir,
      skillIds: payload.skillIds,
      useBrain: payload.useBrain ?? true,
      status: 'ready',
      summary: parsed.summary || `Plan generado por ${PROVIDERS_META[coordinator].name}`,
      steps,
      createdAt: now,
      updatedAt: now,
    };

    const saved = this.store.upsertMission(mission);
    this.broadcastMission(saved);
    return saved;
  }

  private buildResolvedPrompt(mission: Mission, step: MissionStep): string {
    let prompt = step.prompt;
    let usedTemplate = false;

    for (const depId of step.dependsOn) {
      const depStep = mission.steps.find((s) => s.id === depId);
      if (!depStep?.output) continue;
      const token = `{{${depId}}}`;
      if (prompt.includes(token)) {
        prompt = prompt.split(token).join(depStep.output);
        usedTemplate = true;
      }
    }

    const isMediaProvider = step.provider === 'tripo' || step.provider === 'elevenlabs';
    if (!usedTemplate && !isMediaProvider && step.dependsOn.length > 0) {
      const contextBlocks = step.dependsOn
        .map((depId) => {
          const depStep = mission.steps.find((s) => s.id === depId);
          if (!depStep?.output) return null;
          return `### Resultado de "${depStep.title}" (${PROVIDERS_META[depStep.provider].name})\n${depStep.output.slice(0, 6000)}`;
        })
        .filter(Boolean);

      if (contextBlocks.length > 0) {
        prompt = `${prompt}\n\n---\nContexto generado por pasos anteriores:\n\n${contextBlocks.join('\n\n')}`;
      }
    }

    return prompt;
  }

  private async runSingleStep(mission: Mission, step: MissionStep): Promise<void> {
    const runId = crypto.randomUUID();
    if (!this.missionActiveRuns.has(mission.id)) {
      this.missionActiveRuns.set(mission.id, new Set());
    }
    this.missionActiveRuns.get(mission.id)!.add(runId);

    step.status = 'running';
    step.startedAt = new Date().toISOString();
    step.finishedAt = undefined;
    step.error = undefined;
    step.output = '';
    step.progress = 0;
    step.logs = [];
    this.store.upsertMission(mission);
    this.broadcastMission(mission);

    const resolvedPrompt = this.buildResolvedPrompt(mission, step);

    try {
      const result = await this.runTrackedExecution(
        {
          runId,
          provider: step.provider,
          taskType: step.taskType,
          prompt: resolvedPrompt,
          workspaceDir: mission.workspaceDir,
          params: {
            ...step.params,
            model: step.model || step.params?.model,
            effort: step.effort || step.params?.effort,
          },
          missionId: mission.id,
          stepId: step.id,
          skillIds: step.skillIds ?? mission.skillIds,
          useBrain: step.useBrain ?? mission.useBrain,
          agentName: step.title,
          agentRole: `Paso ${step.id} (${PROVIDERS_META[step.provider].name})`,
        },
        (event) => {
          if (event.kind === 'delta' && event.delta) {
            step.output += event.delta;
          } else if (event.kind === 'progress' && typeof event.progress === 'number') {
            step.progress = event.progress;
          } else if (
            (event.kind === 'log' || event.kind === 'status' || event.kind === 'brain' || event.kind === 'tool') &&
            event.message
          ) {
            step.logs.push(event.message);
            if (step.logs.length > 50) step.logs = step.logs.slice(-50);
          } else if (event.kind === 'artifact' && event.artifact) {
            step.artifacts.push(event.artifact);
          }
        }
      );

      step.output = result.output || step.output;
      if (result.artifacts.length > 0) {
        const existingIds = new Set(step.artifacts.map((a) => a.id));
        for (const a of result.artifacts) {
          if (!existingIds.has(a.id)) step.artifacts.push(a);
        }
      }

      step.status = 'completed';
      step.progress = 100;
      step.finishedAt = new Date().toISOString();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      step.status = mission.status === 'cancelled' ? 'cancelled' : 'failed';
      step.error = msg;
      step.finishedAt = new Date().toISOString();
    } finally {
      this.missionActiveRuns.get(mission.id)?.delete(runId);
      const saved = this.store.upsertMission(mission);
      this.broadcastMission(saved);
    }
  }

  public async executeMissionStep(missionId: string, stepId: string): Promise<Mission> {
    const mission = this.store.getMission(missionId);
    if (!mission) throw new Error('Misión no encontrada.');
    const step = mission.steps.find((s) => s.id === stepId);
    if (!step) throw new Error('Paso no encontrado.');

    mission.status = 'running';
    this.store.upsertMission(mission);
    this.broadcastMission(mission);

    await this.runSingleStep(mission, step);

    const allDone = mission.steps.every((s) => s.status === 'completed');
    const anyFailed = mission.steps.some((s) => s.status === 'failed');
    mission.status = allDone ? 'completed' : anyFailed ? 'failed' : 'ready';
    const saved = this.store.upsertMission(mission);
    this.broadcastMission(saved);
    return saved;
  }

  public async executeMission(missionId: string): Promise<Mission> {
    const mission = this.store.getMission(missionId);
    if (!mission) throw new Error('Misión no encontrada.');

    for (const s of mission.steps) {
      if (s.status !== 'completed') {
        s.status = 'pending';
        s.error = undefined;
      }
    }
    mission.status = 'running';
    this.store.upsertMission(mission);
    this.broadcastMission(mission);

    while (mission.status === 'running') {
      const pending = mission.steps.filter((s) => s.status === 'pending');
      if (pending.length === 0) break;

      let progressed = false;
      const runnable: MissionStep[] = [];

      for (const step of pending) {
        const deps = step.dependsOn
          .map((id) => mission.steps.find((s) => s.id === id))
          .filter((s): s is MissionStep => Boolean(s));

        if (deps.some((d) => d.status === 'failed' || d.status === 'skipped' || d.status === 'cancelled')) {
          step.status = 'skipped';
          step.error = 'Omitido porque un paso previo falló o fue cancelado.';
          progressed = true;
          continue;
        }

        if (deps.every((d) => d.status === 'completed')) {
          runnable.push(step);
        }
      }

      if (runnable.length > 0) {
        progressed = true;
        await Promise.all(runnable.map((step) => this.runSingleStep(mission, step)));
      }

      if (!progressed) {
        for (const step of pending) {
          step.status = 'failed';
          step.error = 'Dependencia circular o no resoluble.';
        }
        break;
      }
    }

    const latestStatus = this.store.getMission(missionId)?.status ?? mission.status;
    if (latestStatus !== 'cancelled') {
      const anyFailed = mission.steps.some((s) => s.status === 'failed');
      mission.status = anyFailed ? 'failed' : 'completed';
    } else {
      mission.status = 'cancelled';
    }

    const saved = this.store.upsertMission(mission);
    this.broadcastMission(saved);
    return saved;
  }
}
