import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Box,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleDashed,
  Copy,
  FileText,
  FolderOpen,
  Globe,
  History,
  Loader2,
  Play,
  Plus,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Wand2,
  XCircle,
} from 'lucide-react';
import type {
  BlenderMcpStatus,
  EffortLevel,
  ExtensionsState,
  Mission,
  MissionStep,
  ProjectBrain,
  ProviderConfig,
  ProviderId,
  ProviderStatus,
  ProviderUsageSummary,
  TaskType,
  UiLanguage,
} from '@shared/types';
import { PROVIDER_ORDER, PROVIDERS_META } from '@shared/providers-meta';
import { ProviderBadge, ProviderIcon } from '../components/ProviderBadge';
import { ModelSelector } from '../components/ModelSelector';
import { EffortSelector } from '../components/EffortSelector';
import { UsageInlinePill } from '../components/UsagePanel';
import { ModelViewer3D } from '../components/ModelViewer3D';
import { AudioPlayerCard } from '../components/AudioPlayerCard';
import { tr } from '../i18n/translations';

interface MissionControlViewProps {
  missions: Mission[];
  configs: Record<ProviderId, ProviderConfig>;
  statuses: Record<ProviderId, ProviderStatus>;
  usage: Record<ProviderId, ProviderUsageSummary>;
  extensions: ExtensionsState;
  brain: ProjectBrain | null;
  blender: BlenderMcpStatus;
  workspaceDir: string;
  defaultCoordinator: ProviderId;
  uiLanguage: UiLanguage;
  onSyncModels: (id: ProviderId) => Promise<void>;
  onPickWorkspace: () => void;
  onGenerateBrain: () => Promise<void>;
  onToggleBlenderTunnel: () => Promise<void>;
  onMissionCreatedOrUpdated: (mission: Mission) => void;
  onMissionDeleted: (missionId: string) => void;
  onOpenConnections: () => void;
  onOpenTracker: () => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

const TEMPLATES = [
  {
    label: 'Personaje NPC (Código + 3D + Voz)',
    goal: 'Diseña un NPC robot guía llamado "Vega" para un juego sci-fi: escribe su personalidad y diálogo, genera su modelo 3D estilizado en Tripo, produce su línea de voz en ElevenLabs y crea el componente TypeScript del sistema de diálogo.',
  },
  {
    label: 'Dashboard UI Generativa + Backend',
    goal: 'Crea un dashboard interactivo en HTML/Tailwind (UI Generativa) con métricas en tiempo real y escribe el servicio TypeScript que alimenta sus datos usando el Cerebro del Proyecto.',
  },
  {
    label: 'Auditoría + Refactor Multi-Agente',
    goal: 'Analiza los hilos de funciones del proyecto con Antigravity, propone mejoras de arquitectura con Claude e implementa refactor + tests unitarios con Codex.',
  },
];

const COORDINATORS: ProviderId[] = ['claude', 'antigravity', 'codex', 'local'];

export function MissionControlView({
  missions,
  configs,
  statuses,
  usage,
  extensions,
  brain,
  blender,
  workspaceDir,
  defaultCoordinator,
  uiLanguage,
  onSyncModels,
  onPickWorkspace,
  onGenerateBrain,
  onToggleBlenderTunnel,
  onMissionCreatedOrUpdated,
  onMissionDeleted,
  onOpenConnections,
  onOpenTracker,
  onNotify,
}: MissionControlViewProps) {
  const lang = uiLanguage;
  const [goal, setGoal] = useState('');
  const [coordinator, setCoordinator] = useState<ProviderId>(defaultCoordinator || 'claude');
  const [coordinatorModel, setCoordinatorModel] = useState<string>(
    configs[defaultCoordinator || 'claude']?.model || 'claude-sonnet-5-5'
  );
  const [coordinatorEffort, setCoordinatorEffort] = useState<EffortLevel>(
    configs[defaultCoordinator || 'claude']?.effort || 'medium'
  );
  const [selectedProviders, setSelectedProviders] = useState<ProviderId[]>(PROVIDER_ORDER);
  const [selectedSkillIds, setSelectedSkillIds] = useState<string[]>(
    extensions.skills.filter((s) => s.enabled).map((s) => s.id)
  );
  const [useBrain, setUseBrain] = useState(true);
  const [useWebSearch, setUseWebSearch] = useState(false);
  const [showPlanRawMd, setShowPlanRawMd] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [delegatingSubId, setDelegatingSubId] = useState<string | null>(null);
  const [activeMissionId, setActiveMissionId] = useState<string | null>(missions[0]?.id ?? null);
  const [expandedStepId, setExpandedStepId] = useState<string | null>(null);

  // Progressive disclosure toggles — ALL CLOSED BY DEFAULT for a calm, intuitive UI
  const [showSkillsBar, setShowSkillsBar] = useState(false);
  const [showSubAgentsBar, setShowSubAgentsBar] = useState(false);
  const [showAdvancedOpts, setShowAdvancedOpts] = useState(false);
  const [showHistoryPane, setShowHistoryPane] = useState(false);

  const activeMission = useMemo(
    () => missions.find((m) => m.id === activeMissionId) ?? missions[0] ?? null,
    [missions, activeMissionId]
  );

  const toggleProvider = (id: ProviderId) => {
    setSelectedProviders((prev) =>
      prev.includes(id) ? (prev.length > 1 ? prev.filter((p) => p !== id) : prev) : [...prev, id]
    );
  };

  const toggleSkill = (id: string) => {
    setSelectedSkillIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleCoordinatorChange = (next: ProviderId) => {
    setCoordinator(next);
    setCoordinatorModel(configs[next]?.model || PROVIDERS_META[next].defaultModel);
    setCoordinatorEffort(configs[next]?.effort || 'medium');
  };

  const handlePlan = async () => {
    if (planning) return;
    if (!goal.trim()) {
      onNotify('Describe primero tu objetivo para que el coordinador genere el plan.', 'error');
      return;
    }
    if (!statuses[coordinator]?.connected) {
      onNotify(
        `${PROVIDERS_META[coordinator].name} no está conectado aún. Conéctalo en "Conexiones & Auth".`,
        'error'
      );
      return;
    }

    setPlanning(true);
    try {
      const mission = await window.dopeyes.planMission({
        goal: goal.trim(),
        coordinator,
        coordinatorModel,
        coordinatorEffort,
        workspaceDir,
        enabledProviders: selectedProviders,
        skillIds: selectedSkillIds,
        useBrain,
        useWebSearch,
      });
      onMissionCreatedOrUpdated(mission);
      setActiveMissionId(mission.id);
      setExpandedStepId(null);
      onNotify(
        tr(
          lang,
          `Plan .md generado con ${mission.steps.length} pasos. Revísalo y apruébalo para comenzar a implementar.`,
          `Master plan (.md) generated with ${mission.steps.length} steps. Review & approve to start implementation.`
        ),
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error generando el plan', 'error');
    } finally {
      setPlanning(false);
    }
  };

  const handleQuickDelegateSubAgent = async (subAgentId: string) => {
    const sub = extensions.subAgents.find((a) => a.id === subAgentId);
    if (!sub) return;
    if (!goal.trim()) {
      onNotify('Escribe una instrucción arriba para delegarla a este sub-agente.', 'error');
      return;
    }
    if (!statuses[sub.provider]?.connected) {
      onNotify(
        `El proveedor ${PROVIDERS_META[sub.provider].name} del sub-agente "${sub.name}" no está conectado.`,
        'error'
      );
      return;
    }

    setDelegatingSubId(subAgentId);
    onOpenTracker();
    try {
      await window.dopeyes.delegateSubAgent({
        subAgentId,
        prompt: goal.trim(),
        workspaceDir,
        extraSkillIds: selectedSkillIds,
        useBrain,
      });
      onNotify(`Sub-agente "${sub.name}" completó la tarea.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error delegando sub-agente', 'error');
    } finally {
      setDelegatingSubId(null);
    }
  };

  const handleCreateManualMission = async () => {
    const now = new Date().toISOString();
    const id = `manual-${Date.now().toString(36)}`;
    const mission: Mission = {
      id,
      goal: goal.trim() || 'Misión personalizada multi-IA',
      coordinator,
      coordinatorModel,
      workspaceDir,
      skillIds: selectedSkillIds,
      useBrain,
      status: 'ready',
      summary: 'Plan manual editable — asigna modelos, skills y pasos a cualquier suscripción.',
      steps: [
        {
          id: 'step-1',
          title: 'Paso 1: Diseño / Código',
          description: 'Tarea delegada inicial',
          provider: coordinator,
          model: coordinatorModel,
          taskType: 'code',
          prompt: goal.trim() || 'Escribe el concepto inicial...',
          dependsOn: [],
          skillIds: selectedSkillIds,
          useBrain,
          status: 'pending',
          output: '',
          logs: [],
          artifacts: [],
        },
      ],
      createdAt: now,
      updatedAt: now,
    };
    const saved = await window.dopeyes.saveMission(mission);
    onMissionCreatedOrUpdated(saved);
    setActiveMissionId(saved.id);
    setExpandedStepId('step-1');
  };

  const updateActiveMission = async (updater: (m: Mission) => Mission) => {
    if (!activeMission) return;
    const next = updater(structuredClone(activeMission));
    const saved = await window.dopeyes.saveMission(next);
    onMissionCreatedOrUpdated(saved);
  };

  const handleAddStep = async () => {
    if (!activeMission) return;
    const nextIdx = activeMission.steps.length + 1;
    const newId = `step-${nextIdx}-${Date.now().toString(36).slice(-3)}`;
    await updateActiveMission((m) => {
      m.steps.push({
        id: newId,
        title: `Paso ${nextIdx}`,
        description: 'Subtarea delegada',
        provider: 'claude',
        model: configs.claude?.model || 'claude-sonnet-5-5',
        taskType: 'chat',
        prompt: '',
        dependsOn: [],
        useBrain,
        status: 'pending',
        output: '',
        logs: [],
        artifacts: [],
      });
      return m;
    });
    setExpandedStepId(newId);
  };

  const handleDeleteStep = async (stepId: string) => {
    await updateActiveMission((m) => {
      m.steps = m.steps
        .filter((s) => s.id !== stepId)
        .map((s) => ({ ...s, dependsOn: s.dependsOn.filter((d) => d !== stepId) }));
      return m;
    });
  };

  const handleApproveAndExecuteMission = async () => {
    if (!activeMission) return;
    const missing = Array.from(new Set(activeMission.steps.map((s) => s.provider))).filter(
      (p) => !statuses[p]?.connected
    );
    if (missing.length > 0) {
      onNotify(
        tr(
          lang,
          `Faltan conexiones para: ${missing.map((p) => PROVIDERS_META[p].name).join(', ')}.`,
          `Missing connections for: ${missing.map((p) => PROVIDERS_META[p].name).join(', ')}.`
        ),
        'error'
      );
      return;
    }

    try {
      await window.dopeyes.approveAndExecuteMission(activeMission.id);
      onNotify(
        tr(
          lang,
          'Implementación finalizada. Revisa el resumen actualizado en el archivo .md.',
          'Implementation finished. Check the updated summary in the .md plan.'
        ),
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error executing mission', 'error');
    }
  };

  const handleExecuteMission = handleApproveAndExecuteMission;

  const handleExecuteSingleStep = async (step: MissionStep) => {
    if (!activeMission) return;
    if (!statuses[step.provider]?.connected) {
      onNotify(`${PROVIDERS_META[step.provider].name} no está conectado.`, 'error');
      return;
    }
    try {
      await window.dopeyes.executeMissionStep(activeMission.id, step.id);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error ejecutando paso', 'error');
    }
  };

  const handleCancelMission = async () => {
    if (!activeMission) return;
    await window.dopeyes.cancelMission(activeMission.id);
    onNotify('Misión detenida.', 'info');
  };

  const handleDeleteMission = async (missionId: string) => {
    await window.dopeyes.deleteMission(missionId);
    onMissionDeleted(missionId);
    if (activeMissionId === missionId) {
      const remaining = missions.filter((m) => m.id !== missionId);
      setActiveMissionId(remaining[0]?.id ?? null);
    }
  };

  const anyConnected = PROVIDER_ORDER.some((id) => statuses[id]?.connected);

  return (
    <div className="h-full flex flex-col overflow-hidden bg-[#0b0e14]">
      {/* Top Composer */}
      <div className="p-4 border-b border-zinc-800/80 bg-[#0e1118]/90 space-y-3 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-base font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-400" />
              Centro de Mando & Orquestador
            </h1>
            <p className="text-[11px] text-zinc-400">
              Potencia tu prompt con Skills + Cerebro del Proyecto y delega en paralelo a tus IAs o Sub-Agentes.
            </p>
          </div>

          {!anyConnected && (
            <button
              type="button"
              onClick={onOpenConnections}
              className="px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-200 text-xs font-medium flex items-center gap-1.5 hover:bg-amber-500/25 transition"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              Conectar suscripciones
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Prompt box */}
        <textarea
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (!planning) {
                void handlePlan();
              }
            }
          }}
          rows={2}
          placeholder="Describe la tarea o meta del proyecto (Enter para generar plan, Shift+Enter para nueva línea)..."
          className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-indigo-500 px-3.5 py-2 text-xs sm:text-sm text-zinc-100 placeholder:text-zinc-600 outline-none resize-none"
        />

        {/* Minimal Core Controls Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Coordinator + Model */}
            <div className="flex items-center gap-1.5 bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-1">
              <select
                value={coordinator}
                onChange={(e) => handleCoordinatorChange(e.target.value as ProviderId)}
                className="bg-transparent text-xs font-semibold text-white outline-none"
              >
                {COORDINATORS.map((id) => (
                  <option key={id} value={id} className="bg-zinc-950 text-zinc-100">
                    {PROVIDERS_META[id].name} {statuses[id]?.connected ? '●' : '○'}
                  </option>
                ))}
              </select>
              <ModelSelector
                provider={coordinator}
                config={configs[coordinator]}
                value={coordinatorModel}
                onChange={setCoordinatorModel}
                onSyncModels={onSyncModels}
                compact
                className="max-w-[185px]"
              />
            </div>

            <EffortSelector
              value={coordinatorEffort}
              onChange={setCoordinatorEffort}
              compact
            />

            <UsageInlinePill usage={usage[coordinator]} compact />

            {/* Fast Web Search Toggle */}
            <button
              type="button"
              onClick={() => setUseWebSearch((v) => !v)}
              className={`px-2 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1 transition ${
                useWebSearch
                  ? 'bg-sky-500/15 border-sky-500/40 text-sky-200'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
              title={tr(
                lang,
                'Inyectar búsqueda web rápida y compacta (~350 tokens, gratis)',
                'Inject fast compact web search (~350 tokens, free)'
              )}
            >
              <Globe className="w-3.5 h-3.5 text-sky-400" />
              {useWebSearch ? 'Web ON' : 'Web'}
            </button>

            {/* Brain Toggle */}
            <button
              type="button"
              onClick={() => {
                if (!brain) void onGenerateBrain();
                else setUseBrain((v) => !v);
              }}
              className={`px-2 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1 transition ${
                useBrain && brain
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
              title="Inyectar contexto exacto del Cerebro del Proyecto"
            >
              <Brain className="w-3.5 h-3.5 text-emerald-400" />
              {brain ? (useBrain ? 'Cerebro ON' : 'Cerebro OFF') : 'Cerebro'}
            </button>

            {/* Blender MCP Tunnel Toggle */}
            <button
              type="button"
              onClick={() => void onToggleBlenderTunnel()}
              className={`px-2 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1 transition ${
                blender.enabled
                  ? blender.connected
                    ? 'bg-orange-500/20 border-orange-500/45 text-orange-200'
                    : 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
              title={
                blender.enabled
                  ? blender.connected
                    ? `Túnel Blender MCP activo y conectado (${blender.host}:${blender.port})`
                    : `Túnel Blender MCP activo (esperando Blender en ${blender.host}:${blender.port})`
                  : 'Activar túnel Blender MCP para que los agentes editen en Blender'
              }
            >
              <Box className="w-3.5 h-3.5 text-orange-400" />
              {blender.enabled
                ? blender.connected
                  ? 'Blender MCP ON'
                  : 'Blender MCP (esperando)'
                : 'Blender MCP'}
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowHistoryPane((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1 transition ${
                showHistoryPane
                  ? 'bg-indigo-500/15 border-indigo-500/40 text-indigo-200'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
              title="Mostrar u ocultar historial de misiones"
            >
              <History className="w-3.5 h-3.5" />
              {missions.length}
            </button>
            <button
              type="button"
              onClick={() => void handleCreateManualMission()}
              className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-medium text-zinc-200 flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              Manual
            </button>
            <button
              type="button"
              disabled={planning}
              onClick={() => void handlePlan()}
              className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 shadow-lg shadow-indigo-600/20 transition"
            >
              {planning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
              {planning ? 'Orquestando...' : 'Generar Plan'}
            </button>
          </div>
        </div>

        {/* Collapsible Progressive-Disclosure Bar (CLOSED BY DEFAULT) */}
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-zinc-800/60">
          <button
            type="button"
            onClick={() => setShowSkillsBar((v) => !v)}
            className="text-[11px] px-2 py-0.5 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 flex items-center gap-1 transition"
          >
            {showSkillsBar ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
            Skills ({selectedSkillIds.length})
          </button>

          <button
            type="button"
            onClick={() => setShowSubAgentsBar((v) => !v)}
            className="text-[11px] px-2 py-0.5 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 flex items-center gap-1 transition"
          >
            {showSubAgentsBar ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
            <Bot className="w-3 h-3 text-cyan-400" />
            Sub-Agentes ({extensions.subAgents.length})
          </button>

          <button
            type="button"
            onClick={() => setShowAdvancedOpts((v) => !v)}
            className="text-[11px] px-2 py-0.5 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 flex items-center gap-1 transition"
          >
            {showAdvancedOpts ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
            <SlidersHorizontal className="w-3 h-3 text-zinc-400" />
            Especialistas & Ejemplos
          </button>
        </div>

        {/* Collapsible: Skills */}
        {showSkillsBar && (
          <div className="flex flex-wrap items-center gap-1 pt-1">
            {extensions.skills.map((skill) => {
              const active = selectedSkillIds.includes(skill.id);
              return (
                <button
                  key={skill.id}
                  type="button"
                  onClick={() => toggleSkill(skill.id)}
                  className={`text-[10.5px] px-2 py-0.5 rounded-full border transition ${
                    active
                      ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-200'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-500 hover:text-zinc-300'
                  }`}
                  title={skill.description}
                >
                  ✦ {skill.name}
                </button>
              );
            })}
          </div>
        )}

        {/* Collapsible: Quick Sub-Agents */}
        {showSubAgentsBar && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {extensions.subAgents.map((sub) => (
              <button
                key={sub.id}
                type="button"
                disabled={delegatingSubId === sub.id}
                onClick={() => void handleQuickDelegateSubAgent(sub.id)}
                className="text-[10.5px] px-2.5 py-1 rounded-full bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-cyan-200 flex items-center gap-1 transition"
                title={`Delegar directo a ${sub.name} (${PROVIDERS_META[sub.provider].name} · ${sub.model})`}
              >
                {delegatingSubId === sub.id ? (
                  <Loader2 className="w-2.5 h-2.5 animate-spin" />
                ) : (
                  <Send className="w-2.5 h-2.5" />
                )}
                {sub.name}
              </button>
            ))}
          </div>
        )}

        {/* Collapsible: Specialists & Templates */}
        {showAdvancedOpts && (
          <div className="space-y-2 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] text-zinc-500 uppercase">IAs permitidas:</span>
              {PROVIDER_ORDER.map((id) => {
                const active = selectedProviders.includes(id);
                const connected = Boolean(statuses[id]?.connected);
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => toggleProvider(id)}
                    className={`px-2 py-0.5 rounded-lg border text-[10.5px] font-medium flex items-center gap-1 transition ${
                      active
                        ? 'bg-zinc-800/90 border-zinc-600 text-zinc-100'
                        : 'bg-zinc-950 border-zinc-800/70 text-zinc-500 opacity-55'
                    }`}
                  >
                    <ProviderIcon id={id} className="w-3 h-3" />
                    {PROVIDERS_META[id].name}
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        connected ? 'bg-emerald-400' : 'bg-zinc-600'
                      }`}
                    />
                  </button>
                );
              })}
              <button
                type="button"
                onClick={onPickWorkspace}
                className="px-2 py-0.5 rounded-lg bg-zinc-900 border border-zinc-800 text-[10.5px] text-zinc-400 hover:text-zinc-200 flex items-center gap-1"
              >
                <FolderOpen className="w-3 h-3 text-indigo-400" />
                Carpeta
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] text-zinc-500 uppercase">Ejemplos:</span>
              {TEMPLATES.map((tpl) => (
                <button
                  key={tpl.label}
                  type="button"
                  onClick={() => setGoal(tpl.goal)}
                  className="text-[10.5px] px-2 py-0.5 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-zinc-200 transition"
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Main Split: Collapsible Missions History + Clean Full-Width Execution Board */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0">
        {showHistoryPane && (
          <div className="lg:col-span-3 border-r border-zinc-800/80 overflow-y-auto p-2.5 space-y-2 bg-[#0c0f15]">
            <div className="px-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Historial ({missions.length})
            </div>
            {missions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-800 p-4 text-center text-xs text-zinc-500">
                Sin misiones todavía.
              </div>
            ) : (
              missions.map((m) => {
                const selected = activeMission?.id === m.id;
                const doneSteps = m.steps.filter((s) => s.status === 'completed').length;
                return (
                  <div
                    key={m.id}
                    onClick={() => setActiveMissionId(m.id)}
                    className={`rounded-xl p-2.5 border cursor-pointer transition group ${
                      selected
                        ? 'bg-indigo-500/10 border-indigo-500/40'
                        : 'bg-zinc-900/40 border-zinc-800/80 hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-xs font-semibold text-zinc-100 line-clamp-2">{m.goal}</div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteMission(m.id);
                        }}
                        className="opacity-0 group-hover:opacity-100 text-zinc-500 hover:text-rose-400 p-0.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center justify-between mt-2 text-[10px] text-zinc-400">
                      <span>
                        {doneSteps}/{m.steps.length} pasos
                      </span>
                      <span className="px-1.5 py-0.5 rounded capitalize bg-zinc-800 text-zinc-300">
                        {m.status}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* Active Mission Board */}
        <div
          className={`${showHistoryPane ? 'lg:col-span-9' : 'lg:col-span-12'} overflow-y-auto p-4 space-y-3.5`}
        >
          {!activeMission ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-8">
              <Sparkles className="w-10 h-10 text-zinc-700 mb-3" />
              <p className="text-sm font-medium text-zinc-300">
                Orquestación modular lista
              </p>
              <p className="text-xs text-zinc-500 mt-1 max-w-md">
                Activa las Skills que necesites, genera el Cerebro del Proyecto y crea un plan
                delegado entre tus suscripciones.
              </p>
            </div>
          ) : (
            <>
              <div className="rounded-2xl border border-zinc-800 bg-[#121620] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-white">{activeMission.goal}</div>
                  {activeMission.summary && (
                    <p className="text-[11px] text-zinc-400 mt-1">{activeMission.summary}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleAddStep()}
                    className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-medium text-zinc-200 flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Paso
                  </button>

                  {activeMission.status === 'running' ? (
                    <button
                      type="button"
                      onClick={() => void handleCancelMission()}
                      className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Square className="w-3.5 h-3.5" />
                      {tr(lang, 'Detener', 'Stop')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleApproveAndExecuteMission()}
                      className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-lg shadow-emerald-600/20"
                    >
                      <Play className="w-3.5 h-3.5" />
                      {activeMission.status === 'awaiting_approval' || !activeMission.approved
                        ? tr(lang, 'Aprobar e Implementar', 'Approve & Implement')
                        : tr(lang, 'Re-ejecutar Plan', 'Re-run Plan')}
                    </button>
                  )}
                </div>
              </div>

              {/* Master Plan .md Overview & Approval Gate */}
              <div
                className={`rounded-2xl border p-4 space-y-3 ${
                  activeMission.status === 'awaiting_approval' || !activeMission.approved
                    ? 'border-amber-500/40 bg-amber-500/5'
                    : activeMission.status === 'completed'
                      ? 'border-emerald-500/35 bg-emerald-500/5'
                      : 'border-indigo-500/30 bg-[#121620]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-amber-400 shrink-0" />
                    <div>
                      <div className="text-xs font-bold text-white flex items-center gap-2">
                        {tr(
                          lang,
                          `Plan Maestro (.md) — ${activeMission.steps.length} Pasos`,
                          `Master Plan (.md) — ${activeMission.steps.length} Steps`
                        )}
                        {activeMission.status === 'awaiting_approval' || !activeMission.approved ? (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-200">
                            {tr(lang, 'Pendiente de Aprobación', 'Awaiting Approval')}
                          </span>
                        ) : activeMission.status === 'completed' ? (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-200">
                            {tr(lang, 'Implementado', 'Implemented')}
                          </span>
                        ) : (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-500/40 text-indigo-200">
                            {tr(lang, 'Aprobado', 'Approved')}
                          </span>
                        )}
                      </div>
                      {activeMission.planFilePath && (
                        <div className="text-[10px] font-mono text-zinc-400 truncate max-w-xl">
                          {activeMission.planFilePath}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowPlanRawMd((v) => !v)}
                      className="px-2 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[10.5px] text-zinc-300"
                    >
                      {showPlanRawMd ? tr(lang, 'Vista Resumen', 'Overview View') : 'Raw .md'}
                    </button>
                    {activeMission.planMarkdown && (
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(activeMission.planMarkdown || '');
                          onNotify(tr(lang, 'Plan .md copiado.', 'Plan .md copied.'), 'success');
                        }}
                        className="px-2 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[10.5px] text-zinc-300 flex items-center gap-1"
                      >
                        <Copy className="w-3 h-3" />
                        .md
                      </button>
                    )}
                    {activeMission.planFilePath && (
                      <button
                        type="button"
                        onClick={() => void window.dopeyes.openPathInExplorer(activeMission.planFilePath!)}
                        className="px-2 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[10.5px] text-zinc-300 flex items-center gap-1"
                      >
                        <FolderOpen className="w-3 h-3" />
                        {tr(lang, 'Abrir archivo', 'Open file')}
                      </button>
                    )}
                  </div>
                </div>

                {showPlanRawMd && activeMission.planMarkdown ? (
                  <pre className="rounded-xl bg-zinc-950 border border-zinc-800 p-3 text-[11px] font-mono text-zinc-200 whitespace-pre-wrap max-h-72 overflow-y-auto">
                    {activeMission.planMarkdown}
                  </pre>
                ) : (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                      {activeMission.steps.map((s, idx) => (
                        <div
                          key={s.id}
                          onClick={() => setExpandedStepId(s.id)}
                          className="rounded-xl bg-zinc-950/80 border border-zinc-800 hover:border-indigo-500/40 p-2.5 cursor-pointer transition"
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-[10.5px] font-bold text-indigo-300">
                              #{idx + 1} · {s.title}
                            </span>
                            <span className="text-[9.5px] font-mono px-1.5 py-0.5 rounded bg-zinc-900 text-zinc-400">
                              {PROVIDERS_META[s.provider]?.name ?? s.provider}
                            </span>
                          </div>
                          {s.description && (
                            <p className="text-[10.5px] text-zinc-400 mt-1 line-clamp-2">
                              {s.description}
                            </p>
                          )}
                          <div className="text-[9.5px] font-mono text-zinc-500 mt-1.5 truncate">
                            {s.model || 'default'} · {s.effort || 'medium'}
                          </div>
                        </div>
                      ))}
                    </div>

                    {activeMission.implementationSummary && (
                      <div className="rounded-xl bg-emerald-950/30 border border-emerald-500/25 p-3">
                        <div className="text-[11px] font-bold text-emerald-300 mb-1">
                          {tr(lang, 'Resumen Final de Implementación', 'Final Implementation Summary')}
                        </div>
                        <pre className="text-[11px] text-zinc-200 whitespace-pre-wrap font-sans leading-relaxed">
                          {activeMission.implementationSummary}
                        </pre>
                      </div>
                    )}
                  </div>
                )}

                {(activeMission.status === 'awaiting_approval' || !activeMission.approved) &&
                  activeMission.status !== 'running' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-amber-500/20">
                      <div className="text-[11px] text-amber-200/90 flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
                        {tr(
                          lang,
                          '¿Apruebas este plan de pasos para comenzar a implementar? Puedes editar cualquier paso abajo antes de aprobar.',
                          'Do you approve this step-by-step plan to start implementation? You can edit any step below before approving.'
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleApproveAndExecuteMission()}
                        className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-lg shadow-emerald-600/25 transition"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {tr(lang, 'Sí, aprobar e implementar ahora', 'Approve & Start Implementation')}
                      </button>
                    </div>
                  )}
              </div>

              <div className="space-y-3">
                {activeMission.steps.map((step, index) => {
                  const isExpanded =
                    expandedStepId === step.id ||
                    step.status === 'running' ||
                    step.status === 'completed' ||
                    step.status === 'failed';
                  const providerConnected = Boolean(statuses[step.provider]?.connected);
                  const meta = PROVIDERS_META[step.provider];

                  return (
                    <motion.div
                      key={step.id}
                      layout
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.18 }}
                      className={`rounded-2xl border bg-[#121620] overflow-hidden ${
                        step.status === 'running'
                          ? 'border-indigo-500/60 shadow-lg shadow-indigo-500/10'
                          : step.status === 'completed'
                            ? 'border-emerald-500/30'
                            : step.status === 'failed'
                              ? 'border-rose-500/40'
                              : 'border-zinc-800'
                      }`}
                    >
                      <div
                        onClick={() =>
                          setExpandedStepId(expandedStepId === step.id ? null : step.id)
                        }
                        className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 cursor-pointer hover:bg-zinc-800/30 transition"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="text-[11px] font-mono text-zinc-500">#{index + 1}</span>
                          {step.status === 'completed' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                          ) : step.status === 'running' ? (
                            <Loader2 className="w-4 h-4 text-indigo-400 animate-spin shrink-0" />
                          ) : step.status === 'failed' ? (
                            <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                          ) : (
                            <CircleDashed className="w-4 h-4 text-zinc-500 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-zinc-100 truncate">
                              {step.title}
                            </div>
                            <div className="flex items-center gap-2 text-[10px] text-zinc-500">
                              <span className="font-mono">{step.id}</span>
                              {step.model && (
                                <span className="font-mono text-zinc-400">· {step.model}</span>
                              )}
                              {step.dependsOn.length > 0 && (
                                <span className="text-indigo-300/80">
                                  · depende de: {step.dependsOn.join(', ')}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <ProviderBadge id={step.provider} connected={providerConnected} size="xs" />
                          <button
                            type="button"
                            disabled={step.status === 'running'}
                            onClick={() => void handleExecuteSingleStep(step)}
                            className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-indigo-600 text-zinc-200 hover:text-white text-[11px] font-medium flex items-center gap-1 transition disabled:opacity-50"
                          >
                            <Play className="w-3 h-3" />
                            Ejecutar
                          </button>
                          <button
                            type="button"
                            disabled={step.status === 'running'}
                            onClick={() => void handleDeleteStep(step.id)}
                            className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {step.status === 'running' && (
                        <div className="h-1 bg-zinc-900 overflow-hidden">
                          <div
                            className="h-full bg-indigo-500 transition-all duration-300"
                            style={{ width: `${Math.max(12, step.progress ?? 20)}%` }}
                          />
                        </div>
                      )}

                      {isExpanded && (
                        <div className="px-4 pb-4 pt-2 border-t border-zinc-800/70 space-y-3">
                          <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                            <div>
                              <label className="text-[10px] text-zinc-500 block mb-1">Título</label>
                              <input
                                type="text"
                                value={step.title}
                                onChange={(e) =>
                                  void updateActiveMission((m) => {
                                    const s = m.steps.find((x) => x.id === step.id);
                                    if (s) s.title = e.target.value;
                                    return m;
                                  })
                                }
                                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 outline-none focus:border-indigo-500"
                              />
                            </div>

                            <div>
                              <label className="text-[10px] text-zinc-500 block mb-1">
                                Suscripción IA
                              </label>
                              <select
                                value={step.provider}
                                onChange={(e) => {
                                  const nextProv = e.target.value as ProviderId;
                                  const defaultType = PROVIDERS_META[nextProv].capabilities[0];
                                  void updateActiveMission((m) => {
                                    const s = m.steps.find((x) => x.id === step.id);
                                    if (s) {
                                      s.provider = nextProv;
                                      s.model = configs[nextProv]?.model || PROVIDERS_META[nextProv].defaultModel;
                                      s.taskType = defaultType;
                                    }
                                    return m;
                                  });
                                }}
                                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 outline-none"
                              >
                                {PROVIDER_ORDER.map((pid) => (
                                  <option key={pid} value={pid}>
                                    {PROVIDERS_META[pid].name} {statuses[pid]?.connected ? '●' : '○'}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label className="text-[10px] text-zinc-500 block mb-1">
                                Modelo específico
                              </label>
                              <ModelSelector
                                provider={step.provider}
                                config={configs[step.provider]}
                                value={step.model || configs[step.provider]?.model || meta.defaultModel}
                                onChange={(nextModel) =>
                                  void updateActiveMission((m) => {
                                    const s = m.steps.find((x) => x.id === step.id);
                                    if (s) s.model = nextModel;
                                    return m;
                                  })
                                }
                                className="w-full"
                              />
                            </div>

                            <div>
                              <label className="text-[10px] text-zinc-500 block mb-1">
                                Tipo de tarea
                              </label>
                              <select
                                value={step.taskType}
                                onChange={(e) =>
                                  void updateActiveMission((m) => {
                                    const s = m.steps.find((x) => x.id === step.id);
                                    if (s) s.taskType = e.target.value as TaskType;
                                    return m;
                                  })
                                }
                                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 outline-none"
                              >
                                {meta.capabilities.map((cap) => (
                                  <option key={cap} value={cap}>
                                    {cap}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          {(step.provider === 'claude' ||
                            step.provider === 'antigravity' ||
                            step.provider === 'codex') && (
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <EffortSelector
                                value={step.effort || configs[step.provider]?.effort || 'medium'}
                                onChange={(eff) =>
                                  void updateActiveMission((m) => {
                                    const s = m.steps.find((x) => x.id === step.id);
                                    if (s) s.effort = eff;
                                    return m;
                                  })
                                }
                                compact
                              />
                              <UsageInlinePill usage={usage[step.provider]} compact />
                            </div>
                          )}

                          <div>
                            <label className="text-[10px] text-zinc-500 block mb-1">
                              Prompt delegado (<code className="text-indigo-300">{'{{step-1}}'}</code>{' '}
                              inyecta salida previa)
                            </label>
                            <textarea
                              rows={3}
                              value={step.prompt}
                              onChange={(e) =>
                                void updateActiveMission((m) => {
                                  const s = m.steps.find((x) => x.id === step.id);
                                  if (s) s.prompt = e.target.value;
                                  return m;
                                })
                              }
                              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-200 font-mono outline-none focus:border-indigo-500 resize-y"
                            />
                          </div>

                          {step.error && (
                            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                              {step.error}
                            </div>
                          )}

                          {step.logs.length > 0 && step.status === 'running' && (
                            <div className="text-[11px] font-mono text-indigo-300 bg-zinc-950/80 border border-zinc-800 rounded-lg px-3 py-1.5">
                              {step.logs[step.logs.length - 1]}
                            </div>
                          )}

                          {step.artifacts.map((art) => (
                            <div key={art.id}>
                              {art.type === 'model3d' && art.assetUrl && (
                                <ModelViewer3D
                                  assetUrl={art.assetUrl}
                                  filePath={art.filePath}
                                  title={art.title}
                                  heightClass="h-64"
                                />
                              )}
                              {art.type === 'audio' && art.assetUrl && (
                                <AudioPlayerCard
                                  assetUrl={art.assetUrl}
                                  filePath={art.filePath}
                                  title={art.title}
                                />
                              )}
                            </div>
                          ))}

                          {step.output && (
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between">
                                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                                  Resultado
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    void navigator.clipboard.writeText(step.output);
                                    onNotify('Resultado copiado.', 'success');
                                  }}
                                  className="text-[11px] text-zinc-400 hover:text-white flex items-center gap-1"
                                >
                                  <Copy className="w-3 h-3" />
                                  Copiar
                                </button>
                              </div>
                              <pre className="rounded-xl border border-zinc-800 bg-zinc-950 p-3.5 text-xs font-mono text-zinc-200 whitespace-pre-wrap max-h-80 overflow-y-auto leading-relaxed">
                                {step.output}
                              </pre>
                            </div>
                          )}
                        </div>
                      )}
                    </motion.div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
