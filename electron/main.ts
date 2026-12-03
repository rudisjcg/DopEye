import { app, BrowserWindow, dialog, ipcMain, net, protocol, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type {
  AddonPlugin,
  AgentActivityEntry,
  AppBootstrapData,
  AppSettings,
  AuthMode,
  BlenderMcpConfig,
  BrainLookupEvent,
  EffortLevel,
  ExecutionRequest,
  GenerativeUiItem,
  MarketplaceItem,
  MarketplaceLinkAnalysis,
  MarketplaceSource,
  Mission,
  ProviderId,
  ProviderStatus,
  RestrictionRule,
  SkillItem,
  StreamEvent,
  SubAgentTemplate,
  UsageLimitsUpdate,
} from '@shared/types';
import { PROVIDER_ORDER } from '@shared/providers-meta';
import { SecretVault } from './security/vault';
import { LocalStore } from './storage/store';
import { PROVIDER_REGISTRY } from './providers/registry';
import { fetchElevenLabsVoices } from './providers/elevenlabs';
import { OrchestratorEngine } from './orchestrator/engine';
import { ProjectBrainService } from './services/brain';
import { CodeSamplerService } from './services/codesampler';
import { ExtensionsService } from './services/extensions';
import { WorkbenchService } from './services/workbench';
import { UsageService } from './services/usage';
import { MarketplaceService } from './services/marketplace';
import { BlenderMcpService } from './services/blender';
import { FastWebSearchService } from './services/websearch';
import { PersistentLogger } from './services/logger';
import { detectLocalServer } from './providers/local';

// RAM optimization flags for Chromium / V8
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=384 --expose-gc');
app.commandLine.appendSwitch('disk-cache-size', String(32 * 1024 * 1024));

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'dopeyes-asset',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

let mainWindow: BrowserWindow | null = null;
let vault: SecretVault;
let store: LocalStore;
let brainService: ProjectBrainService;
let codeSamplerService: CodeSamplerService;
let extensionsService: ExtensionsService;
let workbenchService: WorkbenchService;
let usageService: UsageService;
let marketplaceService: MarketplaceService;
let blenderService: BlenderMcpService;
let webSearchService: FastWebSearchService;
let persistentLogger: PersistentLogger;
let orchestrator: OrchestratorEngine;
const statusCache = {} as Record<ProviderId, ProviderStatus>;

function sendToRenderer(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

async function checkProviderStatus(id: ProviderId): Promise<ProviderStatus> {
  const adapter = PROVIDER_REGISTRY[id];
  const config = store.getProviderConfig(id, vault);
  const ctx = orchestrator.createProviderContext();
  const status = await adapter.checkStatus(config, ctx);
  statusCache[id] = status;
  if (status.connected && status.quotaLabel) {
    // Parse live percent if ElevenLabs formatted "X / Y caracteres disponibles"
    let pct: number | undefined;
    const ratio = status.quotaLabel.match(/([\d,.\s]+)\s*\/\s*([\d,.\s]+)/);
    if (ratio) {
      const rem = Number(ratio[1].replace(/[^\d]/g, ''));
      const lim = Number(ratio[2].replace(/[^\d]/g, ''));
      if (lim > 0) pct = Math.round((rem / lim) * 100);
    }
    usageService?.recordLiveApiQuota(id, {
      remainingLabel: status.quotaLabel,
      percentLeft: pct,
    });
  }
  return status;
}

async function refreshAllStatuses(targetId?: ProviderId): Promise<Record<ProviderId, ProviderStatus>> {
  if (targetId) {
    await checkProviderStatus(targetId);
    return { ...statusCache };
  }
  await Promise.all(PROVIDER_ORDER.map((id) => checkProviderStatus(id)));
  return { ...statusCache };
}

function registerAssetProtocol(): void {
  protocol.handle('dopeyes-asset', async (request) => {
    try {
      const url = new URL(request.url);
      const rawPath = url.searchParams.get('path');
      if (!rawPath) return new Response('Missing path', { status: 400 });

      const resolved = path.resolve(rawPath);
      const allowedRoot = path.resolve(store.getArtifactsDir());
      if (!resolved.toLowerCase().startsWith(allowedRoot.toLowerCase())) {
        return new Response('Forbidden path', { status: 403 });
      }
      if (!fs.existsSync(resolved)) {
        return new Response('Not found', { status: 404 });
      }
      return net.fetch(pathToFileURL(resolved).toString());
    } catch (err) {
      return new Response(err instanceof Error ? err.message : 'Asset error', { status: 500 });
    }
  });
}

function registerIpcHandlers(): void {
  ipcMain.handle('dopeyes:bootstrap', async (): Promise<AppBootstrapData> => {
    const [statuses, blender] = await Promise.all([
      refreshAllStatuses(),
      blenderService.testConnection(),
    ]);
    const settings = store.getSettings();
    return {
      configs: store.getAllProviderConfigs(vault),
      statuses,
      missions: store.getMissions(),
      artifacts: store.getArtifacts(),
      settings,
      encryptionAvailable: vault.isEncryptionAvailable(),
      artifactsDir: store.getArtifactsDir(),
      logsDir: persistentLogger.getLogsDir(),
      brain: brainService.getBrain(settings.workspaceDir),
      extensions: extensionsService.getState(),
      activities: store.getActivities(),
      generativeUis: store.getGenerativeUis(),
      usage: usageService.getSummary(),
      blender,
    };
  });

  ipcMain.handle('dopeyes:refreshStatuses', async (_e, providerId?: ProviderId) => {
    return refreshAllStatuses(providerId);
  });

  ipcMain.handle('dopeyes:syncProviderModels', async (_e, id: ProviderId) => {
    const currentCfg = store.getProviderConfig(id, vault);

    // Local LLM (Ollama / LM Studio) real-time model discovery — no API key needed
    if (id === 'local') {
      const customUrl = currentCfg.extra?.baseUrl || vault.getApiKey('local') || undefined;
      const detected = await detectLocalServer(
        customUrl && /^https?:\/\//i.test(customUrl) ? customUrl : undefined
      );
      if (detected.running && detected.models.length > 0) {
        const merged = Array.from(new Set([...detected.models, ...(currentCfg.customModels ?? [])])).slice(0, 60);
        store.updateProviderConfig('local', {
          customModels: merged,
          model: detected.models.includes(currentCfg.model)
            ? currentCfg.model
            : detected.loadedModels[0] || detected.models[0],
          extra: {
            ...(currentCfg.extra ?? {}),
            baseUrl: detected.baseUrl || 'http://127.0.0.1:11434',
            backend: detected.backend || 'ollama',
          },
        });
        const updatedCfg = store.getProviderConfig('local', vault);
        workbenchService.log('Main', 'success', `Local models synced: ${detected.models.join(', ')}`);
        return {
          models: merged,
          config: updatedCfg,
          message: detected.message,
        };
      }
      return {
        models: currentCfg.customModels ?? [],
        config: currentCfg,
        message: detected.message,
      };
    }

    const apiKey = vault.getApiKey(id);
    if (!apiKey) {
      return {
        models: currentCfg.customModels ?? [],
        config: currentCfg,
        message: 'Save an API Key to sync live models directly from the provider API (or add any model ID manually below).',
      };
    }

    const discovered: string[] = [];
    try {
      if (id === 'claude') {
        const res = await fetch('https://api.anthropic.com/v1/models', {
          headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
          signal: AbortSignal.timeout(12000),
        });
        if (res.ok) {
          const json = (await res.json()) as { data?: Array<{ id: string }> };
          for (const m of json.data ?? []) if (m.id) discovered.push(m.id);
        } else {
          persistentLogger.write('warn', 'ModelSync', `Anthropic /v1/models returned ${res.status}`);
        }
      } else if (id === 'codex') {
        const res = await fetch('https://api.openai.com/v1/models', {
          headers: { Authorization: `Bearer ${apiKey}` },
          signal: AbortSignal.timeout(12000),
        });
        if (res.ok) {
          const json = (await res.json()) as { data?: Array<{ id: string; created?: number }> };
          const filtered = (json.data ?? [])
            .filter((m) => /^(gpt-|o\d|codex|chatgpt)/i.test(m.id))
            .sort((a, b) => (b.created ?? 0) - (a.created ?? 0));
          for (const m of filtered) discovered.push(m.id);
        } else {
          persistentLogger.write('warn', 'ModelSync', `OpenAI /v1/models returned ${res.status}`);
        }
      } else if (id === 'antigravity') {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models?pageSize=100&key=${encodeURIComponent(apiKey)}`,
          { signal: AbortSignal.timeout(12000) }
        );
        if (res.ok) {
          const json = (await res.json()) as {
            models?: Array<{ name: string; supportedGenerationMethods?: string[] }>;
          };
          const geminiModels = (json.models ?? [])
            .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
            .map((m) => m.name.replace(/^models\//, ''))
            .filter((name) => /gemini|learnlm|gemma/i.test(name))
            .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
          discovered.push(...geminiModels);
        } else {
          persistentLogger.write('warn', 'ModelSync', `Gemini /v1beta/models returned ${res.status}`);
        }
      } else if (id === 'elevenlabs') {
        const res = await fetch('https://api.elevenlabs.io/v1/models', {
          headers: { 'xi-api-key': apiKey },
          signal: AbortSignal.timeout(12000),
        });
        if (res.ok) {
          const json = (await res.json()) as Array<{ model_id: string }>;
          for (const m of json ?? []) if (m.model_id) discovered.push(m.model_id);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not fetch live models.';
      persistentLogger.write('error', 'ModelSync', `${id} sync failed: ${msg}`);
      return {
        models: currentCfg.customModels ?? [],
        config: currentCfg,
        message: msg,
      };
    }

    const merged = Array.from(new Set([...discovered, ...(currentCfg.customModels ?? [])])).slice(0, 80);
    store.updateProviderConfig(id, { customModels: merged });
    const updatedCfg = store.getProviderConfig(id, vault);
    workbenchService.log(
      'Main',
      'success',
      `Live models synced for ${id}: ${discovered.length} models detected.`
    );
    return {
      models: merged,
      config: updatedCfg,
      message:
        discovered.length > 0
          ? `Synced ${discovered.length} live models from ${id}.`
          : 'No new models returned (check your API Key).',
    };
  });

  ipcMain.handle(
    'dopeyes:updateProviderConfig',
    async (
      _e,
      payload: {
        id: ProviderId;
        mode?: AuthMode;
        model?: string;
        effort?: EffortLevel;
        customModels?: string[];
        apiKey?: string;
        clearApiKey?: boolean;
        customCliPath?: string;
        extra?: Record<string, string>;
      }
    ) => {
      if (payload.clearApiKey) {
        vault.deleteApiKey(payload.id);
      } else if (typeof payload.apiKey === 'string' && payload.apiKey.trim()) {
        vault.setApiKey(payload.id, payload.apiKey);
      }

      const updates: {
        mode?: AuthMode;
        model?: string;
        effort?: EffortLevel;
        customModels?: string[];
        customCliPath?: string;
        extra?: Record<string, string>;
      } = {};
      if (payload.mode) updates.mode = payload.mode;
      if (payload.model) updates.model = payload.model;
      if (payload.effort) updates.effort = payload.effort;
      if (payload.customModels) updates.customModels = payload.customModels;
      if (payload.customCliPath !== undefined) updates.customCliPath = payload.customCliPath || undefined;
      if (payload.extra) updates.extra = payload.extra;

      if (Object.keys(updates).length > 0) {
        store.updateProviderConfig(payload.id, updates);
      }

      const status = await checkProviderStatus(payload.id);
      const config = store.getProviderConfig(payload.id, vault);
      return { config, status };
    }
  );

  ipcMain.handle('dopeyes:startOAuthLogin', async (_e, id: ProviderId) => {
    const adapter = PROVIDER_REGISTRY[id];
    if (!adapter.startOAuthLogin) return { ok: false, message: 'Este proveedor utiliza API Key.' };
    return adapter.startOAuthLogin(store.getProviderConfig(id, vault));
  });

  ipcMain.handle('dopeyes:logoutCli', async (_e, id: ProviderId) => {
    const adapter = PROVIDER_REGISTRY[id];
    if (!adapter.logoutCli) return { ok: false, message: 'Este proveedor no tiene sesión CLI.' };
    const res = await adapter.logoutCli(store.getProviderConfig(id, vault));
    await checkProviderStatus(id);
    return res;
  });

  ipcMain.handle('dopeyes:installCli', async (_e, id: ProviderId) => {
    const adapter = PROVIDER_REGISTRY[id];
    if (!adapter.installCli) return { ok: false, message: 'No hay instalador automático.' };
    return adapter.installCli();
  });

  ipcMain.handle('dopeyes:executeDirect', async (_e, req: ExecutionRequest) => {
    return orchestrator.executeDirect(req);
  });

  ipcMain.handle(
    'dopeyes:delegateSubAgent',
    async (
      _e,
      payload: {
        subAgentId: string;
        prompt: string;
        workspaceDir?: string;
        extraSkillIds?: string[];
        useBrain?: boolean;
      }
    ) => orchestrator.delegateSubAgent(payload)
  );

  ipcMain.handle('dopeyes:cancelRun', async (_e, runId: string) => ({
    ok: orchestrator.cancelRun(runId),
  }));

  ipcMain.handle(
    'dopeyes:planMission',
    async (
      _e,
      payload: {
        goal: string;
        coordinator: ProviderId;
        coordinatorModel?: string;
        workspaceDir: string;
        enabledProviders?: ProviderId[];
        skillIds?: string[];
        useBrain?: boolean;
      }
    ) => {
      const statuses = Object.keys(statusCache).length ? statusCache : await refreshAllStatuses();
      return orchestrator.planMission(payload, statuses);
    }
  );

  ipcMain.handle('dopeyes:saveMission', async (_e, mission: Mission) => {
    const saved = store.upsertMission(mission);
    sendToRenderer('dopeyes:missionUpdate', saved);
    return saved;
  });

  ipcMain.handle('dopeyes:deleteMission', async (_e, missionId: string) => {
    store.deleteMission(missionId);
    return { ok: true };
  });

  ipcMain.handle('dopeyes:approveAndExecuteMission', async (_e, missionId: string) =>
    orchestrator.approveAndExecuteMission(missionId)
  );

  ipcMain.handle('dopeyes:executeMission', async (_e, missionId: string) =>
    orchestrator.executeMission(missionId)
  );

  ipcMain.handle('dopeyes:executeMissionStep', async (_e, missionId: string, stepId: string) =>
    orchestrator.executeMissionStep(missionId, stepId)
  );

  ipcMain.handle('dopeyes:cancelMission', async (_e, missionId: string) => ({
    ok: orchestrator.cancelMission(missionId),
  }));

  ipcMain.handle('dopeyes:getElevenLabsVoices', async () => {
    const apiKey = vault.getApiKey('elevenlabs');
    if (!apiKey) return [];
    return fetchElevenLabsVoices(apiKey);
  });

  ipcMain.handle('dopeyes:updateSettings', async (_e, partial: Partial<AppSettings>) =>
    store.updateSettings(partial)
  );

  ipcMain.handle('dopeyes:pickFolder', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory'],
      title: 'Seleccionar carpeta de trabajo para los agentes',
    });
    return res.canceled ? null : (res.filePaths[0] ?? null);
  });

  ipcMain.handle('dopeyes:pickImageFile', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      title: 'Seleccionar imagen de referencia para Tripo3D',
      filters: [{ name: 'Imágenes', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
    });
    return res.canceled ? null : (res.filePaths[0] ?? null);
  });

  ipcMain.handle('dopeyes:pickJsonFile', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      title: 'Importar manifiesto JSON de Plugin / Addon',
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    return res.canceled ? null : (res.filePaths[0] ?? null);
  });

  ipcMain.handle('dopeyes:openPathInExplorer', async (_e, filePath: string) => {
    if (fs.existsSync(filePath)) shell.showItemInFolder(filePath);
    else await shell.openPath(store.getArtifactsDir());
  });

  ipcMain.handle('dopeyes:openExternalUrl', async (_e, url: string) => {
    if (/^https?:\/\//i.test(url)) await shell.openExternal(url);
  });

  // CodeSampler IPC
  ipcMain.handle('dopeyes:getCodeChanges', async (_e, workspaceDir?: string) =>
    codeSamplerService.getChanges(workspaceDir || store.getSettings().workspaceDir)
  );
  ipcMain.handle('dopeyes:captureCodeBaseline', async (_e, workspaceDir?: string) =>
    codeSamplerService.captureBaseline(workspaceDir || store.getSettings().workspaceDir)
  );
  ipcMain.handle('dopeyes:revertCodeFile', async (_e, filePath: string, workspaceDir?: string) =>
    codeSamplerService.revertFile(workspaceDir || store.getSettings().workspaceDir, filePath)
  );
  ipcMain.handle('dopeyes:readWorkspaceFile', async (_e, filePath: string, workspaceDir?: string) =>
    codeSamplerService.readWorkspaceFile(workspaceDir || store.getSettings().workspaceDir, filePath)
  );

  // Project Brain IPC
  ipcMain.handle('dopeyes:generateProjectBrain', async (_e, workspaceDir?: string) => {
    const target = workspaceDir || store.getSettings().workspaceDir;
    workbenchService.log('Cerebro', 'info', `Indexando proyecto y generando hilos de funciones en ${target}...`);
    const brain = brainService.generateBrain(target);
    workbenchService.log(
      'Cerebro',
      'success',
      `Cerebro listo: ${brain.totalFiles} archivos, ${brain.totalSymbols} símbolos, ${brain.threads.length} hilos.`
    );
    return brain;
  });
  ipcMain.handle('dopeyes:getProjectBrain', async (_e, workspaceDir?: string) =>
    brainService.getBrain(workspaceDir || store.getSettings().workspaceDir)
  );
  ipcMain.handle('dopeyes:queryProjectBrain', async (_e, query: string, workspaceDir?: string) =>
    brainService.queryBrain(workspaceDir || store.getSettings().workspaceDir, query)
  );

  // Extensions IPC
  ipcMain.handle('dopeyes:getExtensions', async () => extensionsService.getState());
  ipcMain.handle('dopeyes:saveSkill', async (_e, skill: SkillItem) =>
    extensionsService.saveSkill(skill)
  );
  ipcMain.handle('dopeyes:deleteSkill', async (_e, id: string) =>
    extensionsService.deleteSkill(id)
  );
  ipcMain.handle('dopeyes:savePlugin', async (_e, plugin: AddonPlugin) =>
    extensionsService.savePlugin(plugin)
  );
  ipcMain.handle('dopeyes:deletePlugin', async (_e, id: string) =>
    extensionsService.deletePlugin(id)
  );
  ipcMain.handle('dopeyes:importPluginFile', async (_e, filePath: string) =>
    extensionsService.importPluginFile(filePath)
  );
  ipcMain.handle('dopeyes:saveRestriction', async (_e, rule: RestrictionRule) =>
    extensionsService.saveRestriction(rule)
  );
  ipcMain.handle('dopeyes:deleteRestriction', async (_e, id: string) =>
    extensionsService.deleteRestriction(id)
  );
  ipcMain.handle('dopeyes:saveSubAgent', async (_e, subAgent: SubAgentTemplate) =>
    extensionsService.saveSubAgent(subAgent)
  );
  ipcMain.handle('dopeyes:deleteSubAgent', async (_e, id: string) =>
    extensionsService.deleteSubAgent(id)
  );

  // Generative UI & Activities IPC
  ipcMain.handle('dopeyes:deleteGenerativeUi', async (_e, id: string) => {
    store.deleteGenerativeUi(id);
    return { ok: true };
  });
  ipcMain.handle('dopeyes:clearActivities', async () => {
    store.clearActivities();
    return { ok: true };
  });

  // VS Code Workbench IPC (Terminal, Problems, Output, Debug, Ports, Memory)
  ipcMain.handle(
    'dopeyes:createTerminal',
    async (_e, payload?: { shell?: 'powershell' | 'cmd'; cwd?: string }) =>
      workbenchService.createTerminal({
        shell: payload?.shell,
        cwd: payload?.cwd || store.getSettings().workspaceDir,
      })
  );
  ipcMain.handle('dopeyes:writeTerminal', async (_e, sessionId: string, input: string) => ({
    ok: workbenchService.writeTerminal(sessionId, input),
  }));
  ipcMain.handle('dopeyes:killTerminal', async (_e, sessionId: string) => ({
    ok: workbenchService.killTerminal(sessionId),
  }));
  ipcMain.handle('dopeyes:listTerminals', async () => workbenchService.listTerminals());
  ipcMain.handle('dopeyes:scanProblems', async (_e, workspaceDir?: string) =>
    workbenchService.scanProblems(workspaceDir || store.getSettings().workspaceDir)
  );
  ipcMain.handle('dopeyes:getOutputLogs', async () => workbenchService.getOutputLogs());
  ipcMain.handle('dopeyes:clearOutputLogs', async () => {
    workbenchService.clearOutputLogs();
    return { ok: true };
  });
  ipcMain.handle('dopeyes:evalDebugCommand', async (_e, command: string) =>
    workbenchService.evalDebugCommand(command, {
      getStatusSummary: () => statusCache,
      getBrainSummary: () => {
        const b = brainService.getBrain(store.getSettings().workspaceDir);
        if (!b) return { indexed: false };
        return {
          indexed: true,
          project: b.projectName,
          stack: b.stack,
          files: b.totalFiles,
          symbols: b.totalSymbols,
          threads: b.threads.length,
          generatedAt: b.generatedAt,
        };
      },
      getMissionsSummary: () =>
        store.getMissions().slice(0, 10).map((m) => ({
          id: m.id,
          goal: m.goal.slice(0, 60),
          status: m.status,
          steps: m.steps.length,
        })),
      getActivitiesSummary: () =>
        store.getActivities().slice(0, 10).map((a) => ({
          agent: a.agentName,
          provider: a.provider,
          model: a.model,
          status: a.status,
          phase: a.phase,
          brainHits: a.brainHits,
        })),
    })
  );
  ipcMain.handle('dopeyes:listOpenPorts', async () => workbenchService.listOpenPorts());
  ipcMain.handle('dopeyes:killPortProcess', async (_e, pid: number) =>
    workbenchService.killPortProcess(pid)
  );
  ipcMain.handle('dopeyes:getMemoryMetrics', async () => workbenchService.getMemoryMetrics());
  ipcMain.handle('dopeyes:optimizeMemory', async () => workbenchService.optimizeMemory());

  // Usage Left (5h + Weekly) IPC
  ipcMain.handle('dopeyes:getUsageSummary', async () => usageService.getSummary());
  ipcMain.handle('dopeyes:updateUsageLimits', async (_e, payload: UsageLimitsUpdate) =>
    usageService.updateLimits(payload)
  );
  ipcMain.handle('dopeyes:resetUsageLedger', async (_e, provider?: ProviderId) =>
    usageService.resetLedger(provider)
  );

  // Unified Marketplace IPC (Claude + ChatGPT/Codex + GitHub Top 5 Stars + Easy Install)
  ipcMain.handle(
    'dopeyes:searchMarketplace',
    async (_e, payload: { query: string; source: MarketplaceSource | 'all' }) =>
      marketplaceService.search(payload)
  );
  ipcMain.handle('dopeyes:inspectGithubRepoInstall', async (_e, fullName: string) =>
    marketplaceService.inspectGithubRepoInstall(fullName)
  );
  ipcMain.handle(
    'dopeyes:easyInstallMarketplaceItem',
    async (
      _e,
      payload: { item: MarketplaceItem; runCliCommand?: string; workspaceDir?: string }
    ) => {
      const { item, runCliCommand, workspaceDir } = payload;
      let extState = extensionsService.getState();

      if (item.kind === 'skill') {
        extState = extensionsService.saveSkill({
          id: `mkt-${item.id}`,
          name: item.name,
          description: `${item.description} (${item.fullName})`,
          category: 'custom',
          instruction: item.skillInstruction || item.description,
          enabled: true,
        });
      } else {
        extState = extensionsService.savePlugin({
          id: `mkt-${item.id}`,
          name: item.name,
          version: '1.0.0',
          description: `${item.description} (${item.fullName})`,
          kind: item.kind === 'mcp' ? 'plugin' : 'addon',
          enabled: true,
          promptHook: item.skillInstruction || undefined,
          capabilities: [item.source, item.kind, ...(item.tags ?? []).slice(0, 3)],
        });
      }

      if (runCliCommand?.trim()) {
        const term = workbenchService.createTerminal({
          shell: 'powershell',
          cwd: workspaceDir || store.getSettings().workspaceDir,
        });
        setTimeout(() => {
          workbenchService.writeTerminal(term.id, runCliCommand.trim());
        }, 450);
      }

      workbenchService.log(
        'Main',
        'success',
        `Instalado desde Marketplace: ${item.name} (${item.fullName})${runCliCommand ? ` + comando en Terminal` : ''}`
      );
      return {
        ok: true,
        message: runCliCommand
          ? `"${item.name}" instalado en DopEyes y ejecutando comando de instalación en Terminal.`
          : `"${item.name}" instalado y activado en DopEyes.`,
        extensions: extState,
      };
    }
  );

  ipcMain.handle('dopeyes:analyzeMarketplaceUrl', async (_e, url: string) =>
    marketplaceService.analyzeUrl(url)
  );

  ipcMain.handle(
    'dopeyes:installAnalyzedLink',
    async (
      _e,
      payload: {
        analysis: MarketplaceLinkAnalysis;
        selectedActionIds: string[];
        workspaceDir?: string;
      }
    ) => {
      const { analysis, selectedActionIds, workspaceDir } = payload;
      const selected = analysis.whatWillInstall.filter((a) => selectedActionIds.includes(a.id));
      let extState = extensionsService.getState();
      const executedCommands: string[] = [];

      for (const action of selected) {
        if (action.type === 'dopeyes_skill') {
          extState = extensionsService.saveSkill({
            id: `mkt-${analysis.item.id}`,
            name: analysis.item.name,
            description: `${analysis.item.description} (${analysis.item.fullName})`,
            category: 'custom',
            instruction: analysis.item.skillInstruction || analysis.item.description,
            enabled: true,
          });
        } else if (action.type === 'dopeyes_plugin') {
          extState = extensionsService.savePlugin({
            id: `mkt-${analysis.item.id}`,
            name: analysis.item.name,
            version: '1.0.0',
            description: `${analysis.item.description} (${analysis.item.fullName})`,
            kind: analysis.detectedKind === 'mcp' ? 'plugin' : 'addon',
            enabled: true,
            promptHook: analysis.item.skillInstruction || undefined,
            capabilities: [
              analysis.detectedKind,
              analysis.urlType,
              ...(analysis.item.tags ?? []).slice(0, 3),
            ],
          });
        } else if ((action.type === 'mcp_server' || action.type === 'cli_command') && action.command) {
          executedCommands.push(action.command.trim());
        }
      }

      if (executedCommands.length > 0) {
        const term = workbenchService.createTerminal({
          shell: 'powershell',
          cwd: workspaceDir || store.getSettings().workspaceDir,
        });
        const combinedCmd = executedCommands.join(' ; ');
        setTimeout(() => {
          workbenchService.writeTerminal(term.id, combinedCmd);
        }, 450);
      }

      workbenchService.log(
        'Main',
        'success',
        `Link instalado (${analysis.item.name}): ${selected.length} acción(es) aplicadas${
          executedCommands.length > 0 ? ` + ${executedCommands.length} comando(s) en Terminal` : ''
        }`
      );

      return {
        ok: true,
        message:
          executedCommands.length > 0
            ? `Instalación aplicada para "${analysis.item.name}" (${selected.length} elemento(s)) y ejecutando ${executedCommands.length} comando(s) en Terminal.`
            : `"${analysis.item.name}" instalado en DopEyes (${selected.length} elemento(s)).`,
        extensions: extState,
        executedCommands,
      };
    }
  );

  // Blender MCP Live Tunnel IPC
  ipcMain.handle('dopeyes:getBlenderStatus', async () => blenderService.getCachedStatus());
  ipcMain.handle('dopeyes:updateBlenderConfig', async (_e, partial: Partial<BlenderMcpConfig>) => {
    const status = await blenderService.updateConfig(partial);
    workbenchService.log(
      'Main',
      status.connected ? 'success' : 'info',
      `Blender MCP actualizado (${status.host}:${status.port}, túnel ${status.enabled ? 'ACTIVO' : 'pausado'}, ${status.connected ? 'CONECTADO' : 'sin conexión'})`
    );
    return status;
  });
  ipcMain.handle('dopeyes:testBlenderConnection', async () => blenderService.testConnection());
  ipcMain.handle('dopeyes:syncBlenderMcpToClis', async () => {
    const res = await blenderService.syncToClis();
    workbenchService.log('CLIs', res.ok ? 'success' : 'warn', res.details.join(' | '));
    return res;
  });
  ipcMain.handle('dopeyes:executeBlenderPython', async (_e, code: string) => {
    const res = await blenderService.executePython(code);
    workbenchService.log(
      'CLIs',
      res.ok ? 'success' : 'error',
      res.ok ? `Blender bpy ejecutado: ${res.output.slice(0, 120)}` : `Blender bpy error: ${res.error}`
    );
    return res;
  });
  ipcMain.handle('dopeyes:exportBlenderAddon', async () => {
    const res = blenderService.exportAddonFile();
    if (res.ok && fs.existsSync(res.filePath)) {
      shell.showItemInFolder(res.filePath);
    }
    workbenchService.log('Main', 'success', `Addon Blender generado en ${res.filePath}`);
    return res;
  });

  // Fast Web Search, Quick Tunnels, Local Models & Persistent Logs IPC
  ipcMain.handle('dopeyes:webSearch', async (_e, query: string) => webSearchService.search(query, 5));

  ipcMain.handle(
    'dopeyes:startPortTunnel',
    async (_e, port: number, provider?: 'cloudflared' | 'localtunnel') =>
      workbenchService.startPortTunnel(port, provider, store.getSettings().workspaceDir)
  );

  ipcMain.handle('dopeyes:detectLocalModels', async () => {
    const cfg = store.getProviderConfig('local', vault);
    const customUrl = cfg.extra?.baseUrl || vault.getApiKey('local') || undefined;
    const detected = await detectLocalServer(
      customUrl && /^https?:\/\//i.test(customUrl) ? customUrl : undefined
    );
    if (detected.running && detected.models.length > 0) {
      const merged = Array.from(new Set([...detected.models, ...(cfg.customModels ?? [])])).slice(0, 60);
      store.updateProviderConfig('local', {
        customModels: merged,
        model: detected.models.includes(cfg.model)
          ? cfg.model
          : detected.loadedModels[0] || detected.models[0],
        extra: {
          ...(cfg.extra ?? {}),
          baseUrl: detected.baseUrl || 'http://127.0.0.1:11434',
          backend: detected.backend || 'ollama',
        },
      });
      await checkProviderStatus('local');
    }
    return detected;
  });

  ipcMain.handle('dopeyes:getLogFilesInfo', async () => persistentLogger.getInfo());

  ipcMain.handle('dopeyes:openLogsFolder', async () => {
    await shell.openPath(persistentLogger.getLogsDir());
  });

  ipcMain.handle('dopeyes:exportErrorReport', async () => {
    const connected = PROVIDER_ORDER.filter((id) => statusCache[id]?.connected);
    const res = persistentLogger.exportDiagnosticReport({
      workspaceDir: store.getSettings().workspaceDir,
      connectedProviders: connected,
    });
    return res;
  });

  ipcMain.handle(
    'dopeyes:reportRendererError',
    async (
      _e,
      payload: { level: 'error' | 'warn'; source: string; message: string; stack?: string }
    ) => {
      persistentLogger.write(payload.level, `UI:${payload.source}`, payload.message, payload.stack);
    }
  );
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1540,
    height: 960,
    minWidth: 1120,
    minHeight: 720,
    backgroundColor: '#0b0d12',
    title: 'DopEyes — Modular AI Orchestration Hub',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: true,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  persistentLogger = new PersistentLogger();
  process.on('uncaughtException', (err) => {
    persistentLogger.write('error', 'Process:uncaughtException', err.message, err.stack);
  });
  process.on('unhandledRejection', (reason) => {
    const msg = reason instanceof Error ? reason.message : String(reason);
    const stack = reason instanceof Error ? reason.stack : undefined;
    persistentLogger.write('error', 'Process:unhandledRejection', msg, stack);
  });

  vault = new SecretVault();
  store = new LocalStore();
  brainService = new ProjectBrainService();
  codeSamplerService = new CodeSamplerService();
  extensionsService = new ExtensionsService();
  workbenchService = new WorkbenchService(
    (ev) => sendToRenderer('dopeyes:terminalData', ev),
    (ev) => sendToRenderer('dopeyes:terminalExit', ev),
    (line) => sendToRenderer('dopeyes:outputLog', line),
    persistentLogger
  );
  usageService = new UsageService((summary) => sendToRenderer('dopeyes:usageUpdate', summary));
  marketplaceService = new MarketplaceService();
  blenderService = new BlenderMcpService();
  webSearchService = new FastWebSearchService();
  orchestrator = new OrchestratorEngine(
    vault,
    store,
    brainService,
    extensionsService,
    usageService,
    blenderService,
    webSearchService,
    persistentLogger,
    (ev: StreamEvent) => {
      if (ev.kind === 'error' && ev.error) {
        workbenchService.log('Orquestador', 'error', `[${ev.provider}] ${ev.error}`);
      } else if (ev.kind === 'brain' && ev.message) {
        workbenchService.log('Cerebro', 'info', ev.message);
      } else if (ev.kind === 'tool' && ev.message) {
        workbenchService.log('CLIs', 'info', ev.message);
      } else if (ev.kind === 'log' && ev.message?.includes('[Escudo Anti-Secretos]')) {
        workbenchService.log('Main', 'warn', ev.message);
      }
      sendToRenderer('dopeyes:stream', ev);
    },
    (m: Mission) => sendToRenderer('dopeyes:missionUpdate', m),
    (a: AgentActivityEntry) => {
      if (a.status === 'completed' || a.status === 'failed') {
        workbenchService.log(
          'Orquestador',
          a.status === 'completed' ? 'success' : 'error',
          `${a.agentName} (${a.provider}/${a.model}): ${a.phase}`
        );
      }
      sendToRenderer('dopeyes:activityUpdate', a);
    },
    (ui: GenerativeUiItem) => {
      workbenchService.log('Orquestador', 'success', `UI Generativa creada: ${ui.title}`);
      sendToRenderer('dopeyes:generativeUiCreated', ui);
    },
    (lookup: BrainLookupEvent) => {
      sendToRenderer('dopeyes:brainLookup', lookup);
    }
  );

  workbenchService.log('Main', 'success', 'DopEyes iniciado en modo bajo consumo RAM.');
  registerAssetProtocol();
  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  workbenchService?.killAllTerminals();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
