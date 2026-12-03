import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, Info, Loader2 } from 'lucide-react';
import type {
  AgentActivityEntry,
  AppBootstrapData,
  AppSettings,
  Artifact,
  BlenderMcpStatus,
  BottomPanelTab,
  BrainLookupEvent,
  EffortLevel,
  ExtensionsState,
  GenerativeUiItem,
  MemoryMetrics,
  Mission,
  ModuleId,
  OutputLogLine,
  PortEntry,
  ProblemsSnapshot,
  ProviderConfig,
  ProviderId,
  ProviderStatus,
  ProviderUsageSummary,
  StreamEvent,
  UsageLimitsUpdate,
} from '@shared/types';
import { Sidebar } from './components/Sidebar';
import { TopModularDock, type WorkspacePreset } from './components/TopModularDock';
import { BottomWorkbench } from './components/BottomWorkbench';
import { StatusBar } from './components/StatusBar';
import { BrainLookupPopup } from './components/BrainLookupPopup';
import { CommandPalette } from './components/CommandPalette';
import { MissionControlView } from './views/MissionControlView';
import { DirectStudioView } from './views/DirectStudioView';
import { VaultView } from './views/VaultView';
import { ConnectionsView } from './views/ConnectionsView';
import { CodeSamplerView } from './views/CodeSamplerView';
import { ProjectBrainView } from './views/ProjectBrainView';
import { GenerativeUiView } from './views/GenerativeUiView';
import { AgentTrackerView } from './views/AgentTrackerView';
import { WebViewModule } from './views/WebViewModule';
import { ExtensionsView } from './views/ExtensionsView';

interface Toast {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'error';
}

export function App() {
  const [data, setData] = useState<AppBootstrapData | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [activeModule, setActiveModule] = useState<ModuleId>('mission');
  // Minimal & intuitive defaults: secondary split & bottom workbench CLOSED by default
  const [dockedModule, setDockedModule] = useState<ModuleId | null>(null);
  const [splitPercent, setSplitPercent] = useState<number>(64);
  const [studioProvider, setStudioProvider] = useState<ProviderId>('claude');
  const [refreshing, setRefreshing] = useState(false);
  const [generatingBrain, setGeneratingBrain] = useState(false);
  const [codeSamplerSignal, setCodeSamplerSignal] = useState(0);
  const [latestStreamEvent, setLatestStreamEvent] = useState<StreamEvent | null>(null);
  const [brainLookupEvent, setBrainLookupEvent] = useState<BrainLookupEvent | null>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);

  // VS Code-Style Bottom Workbench state (CLOSED by default)
  const [bottomOpen, setBottomOpen] = useState<boolean>(false);
  const [bottomTab, setBottomTab] = useState<BottomPanelTab>('terminal');
  const [bottomHeight, setBottomHeight] = useState<number>(240);
  const [bottomMaximized, setBottomMaximized] = useState<boolean>(false);
  const [problems, setProblems] = useState<ProblemsSnapshot | null>(null);
  const [scanningProblems, setScanningProblems] = useState(false);
  const [outputLogs, setOutputLogs] = useState<OutputLogLine[]>([]);
  const [ports, setPorts] = useState<PortEntry[]>([]);
  const [loadingPorts, setLoadingPorts] = useState(false);
  const [memory, setMemory] = useState<MemoryMetrics | null>(null);
  const [webViewRequest, setWebViewRequest] = useState<{
    url: string;
    title: string;
    nonce: number;
  } | null>(null);

  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const draggingSplitRef = useRef(false);
  const draggingBottomRef = useRef(false);

  const notify = useCallback((message: string, tone: 'info' | 'success' | 'error' = 'info') => {
    const id = crypto.randomUUID();
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  // Global keyboard shortcuts: Ctrl+` (Workbench) & Ctrl+K (T3-style Command Palette)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === '`' || e.code === 'Backquote')) {
        e.preventDefault();
        setBottomOpen((v) => !v);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Capture renderer errors & unhandled promise rejections into persistent logs/errors-warnings.log
  useEffect(() => {
    const onErr = (ev: ErrorEvent) => {
      void window.dopeyes.reportRendererError({
        level: 'error',
        source: 'window.onerror',
        message: ev.message || 'Unhandled UI error',
        stack: ev.error?.stack,
      });
    };
    const onRej = (ev: PromiseRejectionEvent) => {
      const reason = ev.reason;
      void window.dopeyes.reportRendererError({
        level: 'error',
        source: 'unhandledrejection',
        message: reason instanceof Error ? reason.message : String(reason),
        stack: reason instanceof Error ? reason.stack : undefined,
      });
    };
    window.addEventListener('error', onErr);
    window.addEventListener('unhandledrejection', onRej);
    return () => {
      window.removeEventListener('error', onErr);
      window.removeEventListener('unhandledrejection', onRej);
    };
  }, []);

  // Draggable split & bottom resize dividers
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (draggingSplitRef.current && splitContainerRef.current) {
        const rect = splitContainerRef.current.getBoundingClientRect();
        const pct = ((e.clientX - rect.left) / rect.width) * 100;
        setSplitPercent(Math.min(76, Math.max(28, pct)));
      }
      if (draggingBottomRef.current) {
        const fromBottom = window.innerHeight - e.clientY - 24;
        setBottomHeight(Math.min(window.innerHeight * 0.65, Math.max(140, fromBottom)));
      }
    };
    const onUp = () => {
      draggingSplitRef.current = false;
      draggingBottomRef.current = false;
      document.body.style.cursor = '';
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  // Live RAM telemetry poll (lightweight, every 8s)
  useEffect(() => {
    const sample = () => {
      window.dopeyes
        .getMemoryMetrics()
        .then(setMemory)
        .catch(() => {});
    };
    sample();
    const timer = setInterval(sample, 8000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let mounted = true;
    window.dopeyes
      .bootstrap()
      .then((boot) => {
        if (mounted) setData(boot);
      })
      .catch((err) => {
        notify(err instanceof Error ? err.message : 'Error inicializando DopEyes', 'error');
      });

    window.dopeyes
      .getOutputLogs()
      .then((logs) => {
        if (mounted) setOutputLogs(logs);
      })
      .catch(() => {});

    window.dopeyes
      .listOpenPorts()
      .then((list) => {
        if (mounted) setPorts(list);
      })
      .catch(() => {});

    const offStream = window.dopeyes.onStreamEvent((event) => {
      setLatestStreamEvent(event);
      if (event.kind === 'done') {
        setCodeSamplerSignal((n) => n + 1);
      }
      if (event.missionId && event.stepId) {
        setData((prev) => {
          if (!prev) return prev;
          const missions = prev.missions.map((m) => {
            if (m.id !== event.missionId) return m;
            return {
              ...m,
              steps: m.steps.map((s) => {
                if (s.id !== event.stepId) return s;
                const next = { ...s };
                if (event.kind === 'delta' && event.delta) {
                  next.output = (next.output || '') + event.delta;
                }
                if (event.kind === 'progress' && typeof event.progress === 'number') {
                  next.progress = event.progress;
                }
                if (
                  (event.kind === 'log' ||
                    event.kind === 'status' ||
                    event.kind === 'brain' ||
                    event.kind === 'tool') &&
                  event.message
                ) {
                  next.logs = [...(next.logs || []).slice(-49), event.message];
                }
                if (event.kind === 'artifact' && event.artifact) {
                  if (!next.artifacts.some((a) => a.id === event.artifact!.id)) {
                    next.artifacts = [...next.artifacts, event.artifact];
                  }
                }
                return next;
              }),
            };
          });

          const artifacts =
            event.kind === 'artifact' &&
            event.artifact &&
            !prev.artifacts.some((a) => a.id === event.artifact!.id)
              ? [event.artifact, ...prev.artifacts]
              : prev.artifacts;

          return { ...prev, missions, artifacts };
        });
      }
    });

    const offMission = window.dopeyes.onMissionUpdate((updated) => {
      setData((prev) => {
        if (!prev) return prev;
        const exists = prev.missions.some((m) => m.id === updated.id);
        const missions = exists
          ? prev.missions.map((m) => (m.id === updated.id ? updated : m))
          : [updated, ...prev.missions];

        const knownArtIds = new Set(prev.artifacts.map((a) => a.id));
        const newArts: Artifact[] = [];
        for (const s of updated.steps) {
          for (const a of s.artifacts) {
            if (!knownArtIds.has(a.id)) {
              knownArtIds.add(a.id);
              newArts.push(a);
            }
          }
        }
        return {
          ...prev,
          missions,
          artifacts: newArts.length > 0 ? [...newArts, ...prev.artifacts] : prev.artifacts,
        };
      });
    });

    const offActivity = window.dopeyes.onActivityUpdate((activity: AgentActivityEntry) => {
      setData((prev) => {
        if (!prev) return prev;
        const exists = prev.activities.some((a) => a.id === activity.id);
        const activities = exists
          ? prev.activities.map((a) => (a.id === activity.id ? activity : a))
          : [activity, ...prev.activities];
        return { ...prev, activities: activities.slice(0, 150) };
      });
    });

    const offGenUi = window.dopeyes.onGenerativeUiCreated((item: GenerativeUiItem) => {
      setData((prev) => {
        if (!prev) return prev;
        if (prev.generativeUis.some((g) => g.id === item.id)) return prev;
        return { ...prev, generativeUis: [item, ...prev.generativeUis] };
      });
    });

    const offOutput = window.dopeyes.onOutputLog((line: OutputLogLine) => {
      setOutputLogs((prev) => [...prev.slice(-499), line]);
    });

    const offUsage = window.dopeyes.onUsageUpdate(
      (usage: Record<ProviderId, ProviderUsageSummary>) => {
        setData((prev) => (prev ? { ...prev, usage } : prev));
      }
    );

    const offBrainLookup = window.dopeyes.onBrainLookup((ev: BrainLookupEvent) => {
      setBrainLookupEvent(ev);
    });

    return () => {
      mounted = false;
      offStream();
      offMission();
      offActivity();
      offGenUi();
      offOutput();
      offUsage();
      offBrainLookup();
    };
  }, [notify]);

  const handleRefreshStatuses = async (providerId?: ProviderId) => {
    setRefreshing(true);
    try {
      const statuses = await window.dopeyes.refreshStatuses(providerId);
      setData((prev) => (prev ? { ...prev, statuses } : prev));
    } finally {
      setRefreshing(false);
    }
  };

  const handleConfigUpdated = (
    id: ProviderId,
    config: ProviderConfig,
    status: ProviderStatus
  ) => {
    setData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        configs: { ...prev.configs, [id]: config },
        statuses: { ...prev.statuses, [id]: status },
      };
    });
  };

  const handleModelChange = async (id: ProviderId, model: string) => {
    const res = await window.dopeyes.updateProviderConfig({ id, model });
    handleConfigUpdated(id, res.config, res.status);
    notify(`Modelo actualizado: ${model}`, 'success');
  };

  const handleEffortChange = async (id: ProviderId, effort: EffortLevel) => {
    const res = await window.dopeyes.updateProviderConfig({ id, effort });
    handleConfigUpdated(id, res.config, res.status);
    notify(`Effort actualizado: ${effort}`, 'success');
  };

  const handleUpdateSettings = async (partial: Partial<AppSettings>) => {
    const next = await window.dopeyes.updateSettings(partial);
    setData((prev) => (prev ? { ...prev, settings: next } : prev));
    if (partial.uiLanguage) {
      notify(
        partial.uiLanguage === 'en' ? 'UI Language switched to English.' : 'Idioma de interfaz cambiado a Español.',
        'success'
      );
    }
  };

  const handleSyncModels = async (id: ProviderId) => {
    const res = await window.dopeyes.syncProviderModels(id);
    const statuses = id === 'local' ? await window.dopeyes.refreshStatuses('local') : data?.statuses;
    setData((prev) =>
      prev
        ? {
            ...prev,
            configs: { ...prev.configs, [id]: res.config },
            statuses: statuses ?? prev.statuses,
          }
        : prev
    );
    notify(res.message, res.models.length > 0 ? 'success' : 'info');
  };

  const handleDetectLocalModels = async () => {
    const res = await window.dopeyes.detectLocalModels();
    const statuses = await window.dopeyes.refreshStatuses('local');
    const boot = await window.dopeyes.bootstrap();
    setData((prev) =>
      prev
        ? {
            ...prev,
            configs: { ...prev.configs, local: boot.configs.local },
            statuses: { ...prev.statuses, local: statuses.local },
          }
        : prev
    );
    notify(res.message, res.running ? 'success' : 'info');
  };

  const handleOpenLogsFolder = async () => {
    await window.dopeyes.openLogsFolder();
  };

  const handleCopyErrorReport = async () => {
    const rep = await window.dopeyes.exportErrorReport();
    await navigator.clipboard.writeText(rep.content);
    notify(`Diagnostic report copied & saved to ${rep.filePath}`, 'success');
  };

  const handleUpdateUsageLimits = async (payload: UsageLimitsUpdate) => {
    const usage = await window.dopeyes.updateUsageLimits(payload);
    setData((prev) => (prev ? { ...prev, usage } : prev));
    notify('Límites y calibración de cuota actualizados.', 'success');
  };

  const handleResetUsageLedger = async (provider: ProviderId) => {
    const usage = await window.dopeyes.resetUsageLedger(provider);
    setData((prev) => (prev ? { ...prev, usage } : prev));
    notify('Contador local de uso reiniciado.', 'info');
  };

  const handleSwitchWorkspace = async (dir: string) => {
    const settings = await window.dopeyes.updateSettings({ workspaceDir: dir });
    const brain = await window.dopeyes.getProjectBrain(dir);
    setData((prev) => (prev ? { ...prev, settings, brain } : prev));
    setCodeSamplerSignal((n) => n + 1);
    notify(`Proyecto conectado: ${dir}`, 'success');
  };

  const handlePickWorkspace = async () => {
    const picked = await window.dopeyes.pickFolder();
    if (!picked) return;
    await handleSwitchWorkspace(picked);
  };

  const handleGenerateBrain = async () => {
    if (!data) return;
    setGeneratingBrain(true);
    try {
      const brain = await window.dopeyes.generateProjectBrain(data.settings.workspaceDir);
      setData((prev) => (prev ? { ...prev, brain } : prev));
      notify(
        `Cerebro generado: ${brain.totalFiles} archivos, ${brain.totalSymbols} funciones y ${brain.threads.length} hilos.`,
        'success'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error generando el Cerebro del Proyecto', 'error');
    } finally {
      setGeneratingBrain(false);
    }
  };

  const handleScanProblems = async () => {
    if (!data) return;
    setScanningProblems(true);
    try {
      const snap = await window.dopeyes.scanProblems(data.settings.workspaceDir);
      setProblems(snap);
      notify(
        snap.errors === 0
          ? `0 errores en ${snap.ranCommand} (${snap.durationMs}ms)`
          : `Detectados ${snap.errors} errores y ${snap.warnings} avisos.`,
        snap.errors === 0 ? 'success' : 'error'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error escaneando problemas', 'error');
    } finally {
      setScanningProblems(false);
    }
  };

  const handleRefreshPorts = async () => {
    setLoadingPorts(true);
    try {
      const list = await window.dopeyes.listOpenPorts();
      setPorts(list);
    } finally {
      setLoadingPorts(false);
    }
  };

  const handleOptimizeMemory = async () => {
    const res = await window.dopeyes.optimizeMemory();
    setMemory(res.metrics);
    notify(res.message, 'success');
  };

  const handleOpenPortInWebView = (url: string, label: string) => {
    setWebViewRequest({ url, title: label, nonce: Date.now() });
    setDockedModule('webview');
  };

  const handleJumpToProvider = (id: ProviderId) => {
    if (!data?.statuses[id]?.connected) {
      setActiveModule('connections');
    } else {
      setStudioProvider(id);
      setActiveModule('studio');
    }
  };

  const handleMissionCreatedOrUpdated = (mission: Mission) => {
    setData((prev) => {
      if (!prev) return prev;
      const exists = prev.missions.some((m) => m.id === mission.id);
      return {
        ...prev,
        missions: exists
          ? prev.missions.map((m) => (m.id === mission.id ? mission : m))
          : [mission, ...prev.missions],
      };
    });
  };

  const handleMissionDeleted = (missionId: string) => {
    setData((prev) => {
      if (!prev) return prev;
      return { ...prev, missions: prev.missions.filter((m) => m.id !== missionId) };
    });
  };

  const handleArtifactCreated = useCallback((art: Artifact) => {
    setData((prev) => {
      if (!prev) return prev;
      if (prev.artifacts.some((a) => a.id === art.id)) return prev;
      return { ...prev, artifacts: [art, ...prev.artifacts] };
    });
  }, []);

  const handleExtensionsUpdated = (extensions: ExtensionsState) => {
    setData((prev) => (prev ? { ...prev, extensions } : prev));
  };

  const handleApplyPreset = (preset: WorkspacePreset) => {
    setActiveModule(preset.left);
    setDockedModule(preset.right);
  };

  const handleBlenderUpdated = (next: BlenderMcpStatus) => {
    setData((prev) => (prev ? { ...prev, blender: next } : prev));
  };

  const handleToggleBlenderTunnel = async () => {
    if (!data) return;
    const nextEnabled = !data.blender.enabled;
    const updated = await window.dopeyes.updateBlenderConfig({ enabled: nextEnabled });
    handleBlenderUpdated(updated);
    if (nextEnabled && !updated.connected) {
      notify(
        `Túnel Blender MCP activado (${updated.host}:${updated.port}), pero Blender no responde aún. Ábrelo en Conexiones & Auth para ver el addon.`,
        'info'
      );
    } else if (nextEnabled && updated.connected) {
      notify(`Túnel Blender MCP activo y conectado (${updated.scene?.objectCount ?? 0} objetos).`, 'success');
    } else {
      notify('Túnel Blender MCP desactivado.', 'info');
    }
  };

  if (!data) {
    return (
      <div className="h-screen w-screen bg-[#090b10] flex flex-col items-center justify-center gap-3 text-zinc-400">
        <Loader2 className="w-7 h-7 text-indigo-400 animate-spin" />
        <p className="text-xs">Iniciando DopEyes Modular Hub...</p>
      </div>
    );
  }

  const runningAgentsCount = data.activities.filter((a) => a.status === 'running').length;

  const renderModule = (mod: ModuleId) => {
    switch (mod) {
      case 'mission':
        return (
          <MissionControlView
            missions={data.missions}
            configs={data.configs}
            statuses={data.statuses}
            usage={data.usage}
            extensions={data.extensions}
            brain={data.brain}
            blender={data.blender}
            workspaceDir={data.settings.workspaceDir}
            defaultCoordinator={data.settings.defaultCoordinator}
            uiLanguage={data.settings.uiLanguage}
            onSyncModels={handleSyncModels}
            onPickWorkspace={() => void handlePickWorkspace()}
            onGenerateBrain={handleGenerateBrain}
            onToggleBlenderTunnel={handleToggleBlenderTunnel}
            onMissionCreatedOrUpdated={handleMissionCreatedOrUpdated}
            onMissionDeleted={handleMissionDeleted}
            onOpenConnections={() => setActiveModule('connections')}
            onOpenTracker={() => setDockedModule('tracker')}
            onNotify={notify}
          />
        );
      case 'studio':
        return (
          <DirectStudioView
            selectedProvider={studioProvider}
            onSelectProvider={setStudioProvider}
            configs={data.configs}
            statuses={data.statuses}
            usage={data.usage}
            extensions={data.extensions}
            brain={data.brain}
            workspaceDir={data.settings.workspaceDir}
            uiLanguage={data.settings.uiLanguage}
            latestStreamEvent={latestStreamEvent}
            onArtifactCreated={handleArtifactCreated}
            onOpenConnections={() => setActiveModule('connections')}
            onModelChange={handleModelChange}
            onEffortChange={handleEffortChange}
            onSyncModels={handleSyncModels}
            onNotify={notify}
          />
        );
      case 'codesampler':
        return (
          <CodeSamplerView
            workspaceDir={data.settings.workspaceDir}
            refreshSignal={codeSamplerSignal}
            onNotify={notify}
          />
        );
      case 'genui':
        return (
          <GenerativeUiView
            items={data.generativeUis}
            configs={data.configs}
            statuses={data.statuses}
            workspaceDir={data.settings.workspaceDir}
            onItemCreated={(item) =>
              setData((prev) =>
                prev && !prev.generativeUis.some((g) => g.id === item.id)
                  ? { ...prev, generativeUis: [item, ...prev.generativeUis] }
                  : prev
              )
            }
            onItemDeleted={(id) =>
              setData((prev) =>
                prev
                  ? { ...prev, generativeUis: prev.generativeUis.filter((g) => g.id !== id) }
                  : prev
              )
            }
            onNotify={notify}
          />
        );
      case 'brain':
        return (
          <ProjectBrainView
            brain={data.brain}
            workspaceDir={data.settings.workspaceDir}
            recentWorkspaces={data.settings.recentWorkspaces ?? [data.settings.workspaceDir]}
            generating={generatingBrain}
            onPickWorkspace={handlePickWorkspace}
            onSwitchWorkspace={handleSwitchWorkspace}
            onGenerateBrain={handleGenerateBrain}
            onNotify={notify}
          />
        );
      case 'tracker':
        return (
          <AgentTrackerView
            activities={data.activities}
            onClearActivities={async () => {
              await window.dopeyes.clearActivities();
              setData((prev) =>
                prev
                  ? { ...prev, activities: prev.activities.filter((a) => a.status === 'running') }
                  : prev
              );
            }}
            onCancelRun={async (runId) => {
              await window.dopeyes.cancelRun(runId);
              notify('Agente cancelado.', 'info');
            }}
          />
        );
      case 'webview':
        return <WebViewModule externalRequest={webViewRequest} />;
      case 'extensions':
        return (
          <ExtensionsView
            extensions={data.extensions}
            configs={data.configs}
            workspaceDir={data.settings.workspaceDir}
            onExtensionsUpdated={handleExtensionsUpdated}
            onOpenTerminal={() => {
              setBottomTab('terminal');
              setBottomOpen(true);
            }}
            onNotify={notify}
          />
        );
      case 'vault':
        return (
          <VaultView
            artifacts={data.artifacts}
            artifactsDir={data.artifactsDir}
            onNotify={notify}
          />
        );
      case 'connections':
        return (
          <ConnectionsView
            configs={data.configs}
            statuses={data.statuses}
            usage={data.usage}
            blender={data.blender}
            encryptionAvailable={data.encryptionAvailable}
            onConfigUpdated={handleConfigUpdated}
            onBlenderUpdated={handleBlenderUpdated}
            onUpdateUsageLimits={handleUpdateUsageLimits}
            onResetUsageLedger={handleResetUsageLedger}
            onRefreshStatuses={handleRefreshStatuses}
            onNotify={notify}
          />
        );
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-[#090b10] text-zinc-100 overflow-hidden">
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <Sidebar
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
          activeModule={activeModule}
          dockedModule={dockedModule}
          onSelectModule={setActiveModule}
          onDockModule={setDockedModule}
          configs={data.configs}
          statuses={data.statuses}
          usage={data.usage}
          workspaceDir={data.settings.workspaceDir}
          onPickWorkspace={() => void handlePickWorkspace()}
          onRefreshStatuses={() => void handleRefreshStatuses()}
          refreshing={refreshing}
          onJumpToProvider={handleJumpToProvider}
          counts={{
            missions: data.missions.length,
            artifacts: data.artifacts.length,
            runningAgents: runningAgentsCount,
            brainSymbols: data.brain?.totalSymbols ?? 0,
            genUis: data.generativeUis.length,
          }}
        />

        <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
          <TopModularDock
            activeModule={activeModule}
            dockedModule={dockedModule}
            workspaceDir={data.settings.workspaceDir}
            recentWorkspaces={data.settings.recentWorkspaces ?? [data.settings.workspaceDir]}
            settings={data.settings}
            logsDir={data.logsDir}
            onUpdateSettings={handleUpdateSettings}
            onOpenCommandPalette={() => setCommandPaletteOpen(true)}
            onOpenLogsFolder={handleOpenLogsFolder}
            onCopyErrorReport={handleCopyErrorReport}
            onPickWorkspace={handlePickWorkspace}
            onSwitchWorkspace={handleSwitchWorkspace}
            onApplyPreset={handleApplyPreset}
            onDockChange={setDockedModule}
            brain={data.brain}
            generatingBrain={generatingBrain}
            onGenerateBrain={handleGenerateBrain}
            onOpenBrainView={() => setActiveModule('brain')}
            runningAgentsCount={runningAgentsCount}
            onOpenTracker={() => {
              if (activeModule === 'tracker') return;
              setDockedModule('tracker');
            }}
          />

          {/* Main Modular Split Canvas */}
          <div ref={splitContainerRef} className="flex-1 flex min-h-0 overflow-hidden">
            <motion.main
              key={activeModule}
              initial={{ opacity: 0.75 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.14 }}
              style={{ width: dockedModule ? `${splitPercent}%` : '100%' }}
              className="h-full min-w-0 overflow-hidden"
            >
              {renderModule(activeModule)}
            </motion.main>

            {dockedModule && (
              <>
                <div
                  onMouseDown={() => {
                    draggingSplitRef.current = true;
                    document.body.style.cursor = 'col-resize';
                  }}
                  className="w-1.5 bg-zinc-900 hover:bg-indigo-500/60 border-x border-zinc-800/90 cursor-col-resize transition shrink-0"
                  title="Arrastra para redimensionar los paneles"
                />
                <motion.section
                  key={`dock-${dockedModule}`}
                  initial={{ opacity: 0, x: 14 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.18 }}
                  style={{ width: `${100 - splitPercent}%` }}
                  className="h-full min-w-0 overflow-hidden"
                >
                  {renderModule(dockedModule)}
                </motion.section>
              </>
            )}
          </div>

          {/* VS Code-Style Bottom Workbench Drawer */}
          <BottomWorkbench
            open={bottomOpen}
            activeTab={bottomTab}
            height={bottomHeight}
            maximized={bottomMaximized}
            workspaceDir={data.settings.workspaceDir}
            problems={problems}
            scanningProblems={scanningProblems}
            outputLogs={outputLogs}
            ports={ports}
            loadingPorts={loadingPorts}
            onSelectTab={(tab) => {
              setBottomTab(tab);
              setBottomOpen(true);
            }}
            onClose={() => setBottomOpen(false)}
            onToggleMaximize={() => setBottomMaximized((v) => !v)}
            onStartResize={() => {
              draggingBottomRef.current = true;
              document.body.style.cursor = 'row-resize';
            }}
            onScanProblems={handleScanProblems}
            onClearOutput={async () => {
              await window.dopeyes.clearOutputLogs();
              setOutputLogs([]);
            }}
            onRefreshPorts={handleRefreshPorts}
            onOpenPortInWebView={handleOpenPortInWebView}
            onNotify={notify}
          />
        </div>
      </div>

      {/* VS Code-Style Bottom Status Bar with Live RAM Meter */}
      <StatusBar
        problems={problems}
        portsCount={ports.length}
        memory={memory}
        brain={data.brain}
        bottomOpen={bottomOpen}
        onOpenBottomTab={(tab) => {
          setBottomTab(tab);
          setBottomOpen(true);
        }}
        onToggleBottom={() => setBottomOpen((v) => !v)}
        onOptimizeMemory={handleOptimizeMemory}
      />

      {/* T3 Chat-Inspired Quick Command Palette (Ctrl+K) */}
      <CommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        settings={data.settings}
        configs={data.configs}
        statuses={data.statuses}
        onSelectModule={setActiveModule}
        onJumpToProvider={handleJumpToProvider}
        onUpdateSettings={handleUpdateSettings}
        onSyncProviderModels={handleSyncModels}
        onDetectLocalModels={handleDetectLocalModels}
        onOpenLogsFolder={handleOpenLogsFolder}
        onCopyErrorReport={handleCopyErrorReport}
        onToggleTerminal={() => setBottomOpen((v) => !v)}
      />

      {/* Live Mini-View Popup when an AI searches the Project Brain */}
      <BrainLookupPopup
        event={brainLookupEvent}
        onDismiss={() => setBrainLookupEvent(null)}
        onOpenBrain={() => {
          setActiveModule('brain');
          setBrainLookupEvent(null);
        }}
      />

      {/* Animated Toasts */}
      <div className="fixed bottom-9 right-4 z-50 flex flex-col gap-2 max-w-sm pointer-events-none">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              className={`pointer-events-auto rounded-xl px-3.5 py-2.5 border shadow-xl text-xs flex items-center gap-2.5 backdrop-blur-md ${
                t.tone === 'success'
                  ? 'bg-emerald-950/90 border-emerald-500/40 text-emerald-100'
                  : t.tone === 'error'
                    ? 'bg-rose-950/90 border-rose-500/40 text-rose-100'
                    : 'bg-zinc-900/95 border-zinc-700 text-zinc-100'
              }`}
            >
              {t.tone === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : t.tone === 'error' ? (
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              ) : (
                <Info className="w-4 h-4 text-indigo-400 shrink-0" />
              )}
              <span className="leading-snug">{t.message}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
export default App;
