import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AudioLines,
  Box,
  Brain,
  Copy,
  GitBranch,
  Globe,
  Image as ImageIcon,
  LayoutGrid,
  Loader2,
  MessageSquarePlus,
  Pin,
  Play,
  RefreshCw,
  Square,
  Trash2,
} from 'lucide-react';
import type {
  Artifact,
  EffortLevel,
  ElevenLabsVoice,
  ExtensionsState,
  ProjectBrain,
  ProviderConfig,
  ProviderId,
  ProviderStatus,
  ProviderUsageSummary,
  StreamEvent,
  TaskType,
  UiLanguage,
} from '@shared/types';
import { PROVIDER_ORDER, PROVIDERS_META } from '@shared/providers-meta';
import { ProviderIcon } from '../components/ProviderBadge';
import { ModelSelector } from '../components/ModelSelector';
import { EffortSelector } from '../components/EffortSelector';
import { UsageInlinePill } from '../components/UsagePanel';
import { ModelViewer3D } from '../components/ModelViewer3D';
import { AudioPlayerCard } from '../components/AudioPlayerCard';
import { tr } from '../i18n/translations';

interface StudioMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  provider?: ProviderId;
  model?: string;
  effort?: EffortLevel;
  durationMs?: number;
  tokens?: { input: number; output: number };
  createdAt: string;
}

interface StudioThread {
  id: string;
  title: string;
  pinned?: boolean;
  branchedFrom?: string;
  messages: StudioMessage[];
  updatedAt: string;
}

const THREADS_STORAGE_KEY = 'dopeyes-studio-threads-v1';

function loadSavedThreads(): StudioThread[] {
  try {
    const raw = localStorage.getItem(THREADS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StudioThread[]) : [];
  } catch {
    return [];
  }
}

interface DirectStudioViewProps {
  selectedProvider: ProviderId;
  onSelectProvider: (id: ProviderId) => void;
  configs: Record<ProviderId, ProviderConfig>;
  statuses: Record<ProviderId, ProviderStatus>;
  usage: Record<ProviderId, ProviderUsageSummary>;
  extensions: ExtensionsState;
  brain: ProjectBrain | null;
  workspaceDir: string;
  uiLanguage: UiLanguage;
  latestStreamEvent: StreamEvent | null;
  onArtifactCreated: (art: Artifact) => void;
  onOpenConnections: () => void;
  onModelChange: (id: ProviderId, model: string) => Promise<void>;
  onEffortChange: (id: ProviderId, effort: EffortLevel) => Promise<void>;
  onSyncModels: (id: ProviderId) => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function DirectStudioView({
  selectedProvider,
  onSelectProvider,
  configs,
  statuses,
  usage,
  extensions,
  brain,
  workspaceDir,
  uiLanguage,
  latestStreamEvent,
  onArtifactCreated,
  onOpenConnections,
  onModelChange,
  onEffortChange,
  onSyncModels,
  onNotify,
}: DirectStudioViewProps) {
  const lang = uiLanguage;
  const [prompt, setPrompt] = useState('');
  const [systemPrompt, setSystemPrompt] = useState('');
  const [llmMode, setLlmMode] = useState<'chat' | 'code'>('code');
  const [generativeUi, setGenerativeUi] = useState(false);
  const [useBrain, setUseBrain] = useState(true);
  const [useWebSearch, setUseWebSearch] = useState(false);
  const [selectedSkillIds, setSelectedSkillIds] = useState<string[]>(
    extensions.skills.filter((s) => s.enabled).map((s) => s.id)
  );
  const [tripoMode, setTripoMode] = useState<'text_to_3d' | 'image_to_3d'>('text_to_3d');
  const [tripoImagePath, setTripoImagePath] = useState<string>('');
  const [elevenMode, setElevenMode] = useState<'tts' | 'sfx'>('tts');
  const [voices, setVoices] = useState<ElevenLabsVoice[]>([]);
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>('');
  const [loadingVoices, setLoadingVoices] = useState(false);
  const [sfxDuration, setSfxDuration] = useState<number>(4);

  // T3 Chat-inspired local-first threads + branching
  const [threads, setThreads] = useState<StudioThread[]>(() => loadSavedThreads());
  const [activeThreadId, setActiveThreadId] = useState<string | null>(() => loadSavedThreads()[0]?.id ?? null);
  const [showThreadsBar, setShowThreadsBar] = useState(true);

  const [running, setRunning] = useState(false);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [output, setOutput] = useState('');
  const [statusLine, setStatusLine] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [resultArtifact, setResultArtifact] = useState<Artifact | null>(null);

  const meta = PROVIDERS_META[selectedProvider];
  const cfg = configs[selectedProvider];
  const st = statuses[selectedProvider];
  const isLlm =
    selectedProvider === 'claude' ||
    selectedProvider === 'antigravity' ||
    selectedProvider === 'codex' ||
    selectedProvider === 'local';

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) ?? null,
    [threads, activeThreadId]
  );

  useEffect(() => {
    try {
      localStorage.setItem(THREADS_STORAGE_KEY, JSON.stringify(threads.slice(0, 40)));
    } catch {
      // ignore quota errors
    }
  }, [threads]);

  const handleNewThread = () => {
    const id = crypto.randomUUID();
    const next: StudioThread = {
      id,
      title: tr(lang, 'Nuevo hilo', 'New thread'),
      messages: [],
      updatedAt: new Date().toISOString(),
    };
    setThreads((prev) => [next, ...prev]);
    setActiveThreadId(id);
    setOutput('');
    setResultArtifact(null);
  };

  const handleForkFromMessage = (msgIndex: number) => {
    if (!activeThread) return;
    const sliced = activeThread.messages.slice(0, msgIndex + 1);
    const id = crypto.randomUUID();
    const forked: StudioThread = {
      id,
      title: `Branch: ${activeThread.title.slice(0, 32)}`,
      branchedFrom: activeThread.title,
      messages: sliced,
      updatedAt: new Date().toISOString(),
    };
    setThreads((prev) => [forked, ...prev]);
    setActiveThreadId(id);
    onNotify(
      tr(
        lang,
        'Rama creada (T3 Branch). Ahora puedes cambiar de modelo y continuar desde este punto.',
        'Branch created. Switch models freely and continue from this message.'
      ),
      'success'
    );
  };

  const handleTogglePinThread = (id: string) => {
    setThreads((prev) =>
      prev
        .map((t) => (t.id === id ? { ...t, pinned: !t.pinned } : t))
        .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))
    );
  };

  const handleDeleteThread = (id: string) => {
    setThreads((prev) => {
      const next = prev.filter((t) => t.id !== id);
      if (activeThreadId === id) setActiveThreadId(next[0]?.id ?? null);
      return next;
    });
  };

  useEffect(() => {
    if (!latestStreamEvent || !activeRunId || latestStreamEvent.runId !== activeRunId) return;
    if (latestStreamEvent.kind === 'delta' && latestStreamEvent.delta) {
      setOutput((prev) => prev + latestStreamEvent.delta);
    } else if (latestStreamEvent.kind === 'progress') {
      if (typeof latestStreamEvent.progress === 'number') setProgress(latestStreamEvent.progress);
      if (latestStreamEvent.message) setStatusLine(latestStreamEvent.message);
    } else if (
      latestStreamEvent.kind === 'status' ||
      latestStreamEvent.kind === 'log' ||
      latestStreamEvent.kind === 'brain' ||
      latestStreamEvent.kind === 'tool'
    ) {
      if (latestStreamEvent.message) setStatusLine(latestStreamEvent.message);
    } else if (latestStreamEvent.kind === 'artifact' && latestStreamEvent.artifact) {
      setResultArtifact(latestStreamEvent.artifact);
      onArtifactCreated(latestStreamEvent.artifact);
    }
  }, [latestStreamEvent, activeRunId, onArtifactCreated]);

  const loadVoices = async () => {
    if (!statuses.elevenlabs?.connected) return;
    setLoadingVoices(true);
    try {
      const list = await window.dopeyes.getElevenLabsVoices();
      setVoices(list);
      if (!selectedVoiceId && list.length > 0) {
        setSelectedVoiceId(configs.elevenlabs?.extra?.defaultVoiceId || list[0].voice_id);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error cargando voces de ElevenLabs', 'error');
    } finally {
      setLoadingVoices(false);
    }
  };

  useEffect(() => {
    if (selectedProvider === 'elevenlabs' && statuses.elevenlabs?.connected && voices.length === 0) {
      void loadVoices();
    }
  }, [selectedProvider, statuses.elevenlabs?.connected]);

  const toggleSkill = (id: string) => {
    setSelectedSkillIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleRun = async () => {
    if (!st?.connected) {
      onNotify(`${meta.name} no está conectado. Conéctalo en "Conexiones & Auth".`, 'error');
      return;
    }
    if (selectedProvider === 'tripo' && tripoMode === 'image_to_3d' && !tripoImagePath) {
      onNotify('Selecciona una imagen de referencia para Tripo Image-to-3D.', 'error');
      return;
    }
    if (!prompt.trim() && !(selectedProvider === 'tripo' && tripoMode === 'image_to_3d')) {
      onNotify('Escribe un prompt antes de ejecutar.', 'error');
      return;
    }

    const runId = crypto.randomUUID();
    const startedMs = Date.now();
    const userText = prompt.trim() || '3D model from reference image';
    setActiveRunId(runId);
    setRunning(true);
    setOutput('');
    setStatusLine(`Running ${meta.name} (${cfg.model} · ${cfg.effort || 'medium'})...`);
    setProgress(selectedProvider === 'tripo' || selectedProvider === 'elevenlabs' ? 5 : null);
    setResultArtifact(null);

    let taskType: TaskType = llmMode;
    if (selectedProvider === 'tripo') taskType = tripoMode;
    if (selectedProvider === 'elevenlabs') taskType = elevenMode;

    // Ensure thread exists for LLM multi-turn & branching
    let targetThreadId = activeThreadId;
    const priorMessages =
      isLlm && activeThread
        ? activeThread.messages.slice(-10).map((m) => ({ role: m.role, content: m.content }))
        : [];

    if (isLlm) {
      const userMsg: StudioMessage = {
        id: crypto.randomUUID(),
        role: 'user',
        content: userText,
        createdAt: new Date().toISOString(),
      };
      if (!targetThreadId || !threads.some((t) => t.id === targetThreadId)) {
        targetThreadId = crypto.randomUUID();
        const created: StudioThread = {
          id: targetThreadId,
          title: userText.slice(0, 44),
          messages: [userMsg],
          updatedAt: userMsg.createdAt,
        };
        setThreads((prev) => [created, ...prev]);
        setActiveThreadId(targetThreadId);
      } else {
        setThreads((prev) =>
          prev.map((t) =>
            t.id === targetThreadId
              ? {
                  ...t,
                  title: t.messages.length === 0 ? userText.slice(0, 44) : t.title,
                  messages: [...t.messages, userMsg],
                  updatedAt: userMsg.createdAt,
                }
              : t
          )
        );
      }
      setPrompt('');
    }

    const voiceObj = voices.find((v) => v.voice_id === selectedVoiceId);

    try {
      const res = await window.dopeyes.executeDirect({
        runId,
        provider: selectedProvider,
        taskType,
        prompt: userText,
        systemPrompt: systemPrompt.trim() || undefined,
        workspaceDir,
        skillIds: isLlm ? selectedSkillIds : undefined,
        useBrain: isLlm ? useBrain : false,
        useWebSearch: isLlm ? useWebSearch : false,
        generativeUi: isLlm ? generativeUi : false,
        messages: priorMessages.length > 0 ? priorMessages : undefined,
        params: {
          model: cfg.model,
          effort: cfg.effort || 'medium',
          voiceId: selectedVoiceId || undefined,
          voiceName: voiceObj?.name,
          durationSeconds: elevenMode === 'sfx' ? sfxDuration : undefined,
          imagePath: tripoMode === 'image_to_3d' ? tripoImagePath : undefined,
          modelVersion: selectedProvider === 'tripo' ? cfg.model : undefined,
        },
      });
      const finalOut = res.output || output;
      setOutput(finalOut);
      if (isLlm && targetThreadId) {
        const assistantMsg: StudioMessage = {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: finalOut,
          provider: selectedProvider,
          model: res.model,
          effort: res.effort,
          durationMs: Date.now() - startedMs,
          tokens: res.usageTokens
            ? { input: res.usageTokens.input, output: res.usageTokens.output }
            : undefined,
          createdAt: new Date().toISOString(),
        };
        setThreads((prev) =>
          prev.map((t) =>
            t.id === targetThreadId
              ? { ...t, messages: [...t.messages, assistantMsg], updatedAt: assistantMsg.createdAt }
              : t
          )
        );
      }
      if (res.artifacts.length > 0) {
        setResultArtifact(res.artifacts[0]);
        onArtifactCreated(res.artifacts[0]);
      }
      setStatusLine(
        `Done (${res.model} · ${Date.now() - startedMs}ms)${res.brainHits ? ` · ${res.brainHits} Brain symbols` : ''}`
      );
      onNotify(`${meta.name} completed.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusLine(`Error: ${msg}`);
      onNotify(msg, 'error');
    } finally {
      setRunning(false);
    }
  };

  const handleCancel = async () => {
    if (!activeRunId) return;
    await window.dopeyes.cancelRun(activeRunId);
    setRunning(false);
    setStatusLine('Cancelado por el usuario.');
  };

  const handlePickTripoImage = async () => {
    const file = await window.dopeyes.pickImageFile();
    if (file) setTripoImagePath(file);
  };

  return (
    <div className="h-full flex flex-col overflow-hidden bg-[#0b0e14]">
      {/* Provider Tabs + Live Model Selector */}
      <div className="px-4 py-3 border-b border-zinc-800/80 bg-[#0e1118] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-1.5">
          {PROVIDER_ORDER.map((id) => {
            const m = PROVIDERS_META[id];
            const active = id === selectedProvider;
            const connected = Boolean(statuses[id]?.connected);
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectProvider(id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-2 border transition ${
                  active
                    ? 'bg-zinc-800 border-zinc-600 text-white shadow-sm'
                    : 'bg-zinc-900/50 border-zinc-800/70 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <span style={{ color: m.accentHex }}>
                  <ProviderIcon id={id} className="w-3.5 h-3.5" />
                </span>
                {m.name}
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    connected ? 'bg-emerald-400' : 'bg-zinc-600'
                  }`}
                />
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-zinc-400">Modelo:</span>
            <ModelSelector
              provider={selectedProvider}
              config={cfg}
              value={cfg.model}
              onChange={(m) => void onModelChange(selectedProvider, m)}
              onSyncModels={onSyncModels}
              compact
            />
          </div>

          {isLlm && (
            <EffortSelector
              value={cfg.effort || 'medium'}
              onChange={(e) => void onEffortChange(selectedProvider, e)}
              compact
            />
          )}

          <UsageInlinePill usage={usage[selectedProvider]} compact />

          {!st?.connected && (
            <button
              type="button"
              onClick={onOpenConnections}
              className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-200 text-xs flex items-center gap-1 hover:bg-amber-500/25"
            >
              <AlertCircle className="w-3.5 h-3.5" />
              Conectar
            </button>
          )}
        </div>
      </div>

      {/* Studio Workspace Split */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0">
        {/* Controls */}
        <div className="lg:col-span-5 border-r border-zinc-800/80 overflow-y-auto p-4 space-y-3.5">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <span style={{ color: meta.accentHex }}>
                  <ProviderIcon id={selectedProvider} className="w-4 h-4" />
                </span>
                Estudio {meta.name}
              </h2>
              <span className="text-[10.5px] font-mono text-zinc-500">
                {cfg.mode === 'cli' ? 'CLI OAuth' : 'API'}
              </span>
            </div>
            {st?.quotaLabel && (
              <div className="mt-1.5 inline-block text-[11px] px-2.5 py-0.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-300">
                {st.quotaLabel}
              </div>
            )}
          </div>

          {isLlm && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-zinc-900 border border-zinc-800 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setLlmMode('code');
                    setGenerativeUi(false);
                  }}
                  className={`py-1.5 rounded-md font-medium transition ${
                    llmMode === 'code' && !generativeUi
                      ? 'bg-indigo-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Código
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLlmMode('chat');
                    setGenerativeUi(false);
                  }}
                  className={`py-1.5 rounded-md font-medium transition ${
                    llmMode === 'chat' && !generativeUi
                      ? 'bg-indigo-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Chat
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLlmMode('code');
                    setGenerativeUi(true);
                  }}
                  className={`py-1.5 rounded-md font-medium flex items-center justify-center gap-1 transition ${
                    generativeUi
                      ? 'bg-cyan-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <LayoutGrid className="w-3 h-3" />
                  UI Gen
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => setUseWebSearch((v) => !v)}
                  className={`text-[10.5px] px-2 py-0.5 rounded-full border flex items-center gap-1 transition ${
                    useWebSearch
                      ? 'bg-sky-500/20 border-sky-500/40 text-sky-200'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-500 hover:text-zinc-300'
                  }`}
                  title={tr(lang, 'Búsqueda web rápida (~350 tokens)', 'Fast low-token web search (~350 tokens)')}
                >
                  <Globe className="w-3 h-3" />
                  {useWebSearch ? 'Web ON' : 'Web'}
                </button>
                <button
                  type="button"
                  onClick={() => setUseBrain((v) => !v)}
                  className={`text-[10.5px] px-2 py-0.5 rounded-full border flex items-center gap-1 transition ${
                    useBrain && brain
                      ? 'bg-fuchsia-500/15 border-fuchsia-500/40 text-fuchsia-200'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-500'
                  }`}
                >
                  <Brain className="w-3 h-3" />
                  {brain ? (useBrain ? 'Cerebro ON' : 'Cerebro OFF') : 'Sin Cerebro'}
                </button>
                {extensions.skills.map((s) => {
                  const active = selectedSkillIds.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => toggleSkill(s.id)}
                      className={`text-[10px] px-2 py-0.5 rounded-full border transition ${
                        active
                          ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-200'
                          : 'bg-zinc-900 border-zinc-800 text-zinc-500 hover:text-zinc-300'
                      }`}
                    >
                      ✦ {s.name}
                    </button>
                  );
                })}
              </div>

              <input
                type="text"
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
                placeholder="Instrucciones extra del sistema (opcional)..."
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-200 outline-none focus:border-indigo-500"
              />
            </div>
          )}

          {selectedProvider === 'tripo' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-zinc-900 border border-zinc-800">
                <button
                  type="button"
                  onClick={() => setTripoMode('text_to_3d')}
                  className={`py-1.5 rounded-md text-xs font-medium transition ${
                    tripoMode === 'text_to_3d'
                      ? 'bg-purple-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Texto a 3D
                </button>
                <button
                  type="button"
                  onClick={() => setTripoMode('image_to_3d')}
                  className={`py-1.5 rounded-md text-xs font-medium transition ${
                    tripoMode === 'image_to_3d'
                      ? 'bg-purple-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Imagen a 3D
                </button>
              </div>

              {tripoMode === 'image_to_3d' && (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => void handlePickTripoImage()}
                    className="w-full py-2.5 px-3 rounded-xl border border-dashed border-zinc-700 hover:border-purple-500 bg-zinc-950 text-xs text-zinc-300 flex items-center justify-center gap-2 transition"
                  >
                    <ImageIcon className="w-4 h-4 text-purple-400" />
                    {tripoImagePath ? 'Cambiar imagen seleccionada' : 'Seleccionar PNG / JPG / WebP'}
                  </button>
                  {tripoImagePath && (
                    <div className="text-[11px] font-mono text-zinc-400 truncate">
                      {tripoImagePath}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {selectedProvider === 'elevenlabs' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-zinc-900 border border-zinc-800">
                <button
                  type="button"
                  onClick={() => setElevenMode('tts')}
                  className={`py-1.5 rounded-md text-xs font-medium transition ${
                    elevenMode === 'tts'
                      ? 'bg-rose-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Texto a Voz (TTS)
                </button>
                <button
                  type="button"
                  onClick={() => setElevenMode('sfx')}
                  className={`py-1.5 rounded-md text-xs font-medium transition ${
                    elevenMode === 'sfx'
                      ? 'bg-rose-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Efectos (SFX)
                </button>
              </div>

              {elevenMode === 'tts' ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] text-zinc-400">Voz de tu cuenta</label>
                    <button
                      type="button"
                      onClick={() => void loadVoices()}
                      disabled={loadingVoices}
                      className="text-[11px] text-rose-400 hover:text-rose-300 flex items-center gap-1"
                    >
                      <RefreshCw className={`w-3 h-3 ${loadingVoices ? 'animate-spin' : ''}`} />
                      Cargar voces
                    </button>
                  </div>
                  <select
                    value={selectedVoiceId}
                    onChange={(e) => setSelectedVoiceId(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-200 outline-none"
                  >
                    {voices.length === 0 ? (
                      <option value="">Rachel (Voz por defecto)</option>
                    ) : (
                      voices.map((v) => (
                        <option key={v.voice_id} value={v.voice_id}>
                          {v.name} {v.category ? `(${v.category})` : ''}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              ) : (
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-zinc-400">
                    <span>Duración</span>
                    <span className="font-mono text-zinc-200">{sfxDuration}s</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={15}
                    step={0.5}
                    value={sfxDuration}
                    onChange={(e) => setSfxDuration(Number(e.target.value))}
                    className="w-full accent-rose-500"
                  />
                </div>
              )}
            </div>
          )}

          <textarea
            rows={6}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={
              selectedProvider === 'tripo'
                ? 'Stylized cybernetic owl drone, matte obsidian carbon fiber and glowing amber eyes...'
                : selectedProvider === 'elevenlabs'
                  ? elevenMode === 'tts'
                    ? 'Bienvenido a DopEyes. Todos tus agentes están listos.'
                    : 'Futuristic power-up chime with warm sub-bass'
                  : `Escribe tu prompt para ${meta.name} (${cfg.model})...`
            }
            className="w-full bg-zinc-950 border border-zinc-800 focus:border-indigo-500 rounded-xl px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 outline-none resize-y"
          />

          {running ? (
            <button
              type="button"
              onClick={() => void handleCancel()}
              className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center justify-center gap-2"
            >
              <Square className="w-4 h-4" />
              Cancelar
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleRun()}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/20 transition"
            >
              <Play className="w-4 h-4" />
              Ejecutar en {meta.name}
            </button>
          )}
        </div>

        {/* Output + T3 Chat-Style Multi-Turn Thread & Branching */}
        <div className="lg:col-span-7 overflow-y-auto p-5 space-y-4 bg-[#0c0f15]">
          {isLlm && (
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-zinc-800/70">
              <div className="flex items-center gap-1.5 overflow-x-auto">
                <button
                  type="button"
                  onClick={handleNewThread}
                  className="px-2.5 py-1 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-indigo-200 text-[11px] font-medium flex items-center gap-1 shrink-0 transition"
                >
                  <MessageSquarePlus className="w-3.5 h-3.5" />
                  {tr(lang, 'Nuevo hilo', 'New chat')}
                </button>
                {showThreadsBar &&
                  threads.slice(0, 6).map((t) => {
                    const active = t.id === activeThread?.id;
                    return (
                      <div
                        key={t.id}
                        onClick={() => setActiveThreadId(t.id)}
                        className={`px-2 py-1 rounded-lg border text-[10.5px] flex items-center gap-1.5 cursor-pointer shrink-0 max-w-[170px] transition ${
                          active
                            ? 'bg-zinc-800 border-zinc-600 text-white'
                            : 'bg-zinc-900/60 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {t.branchedFrom && <GitBranch className="w-3 h-3 text-cyan-400 shrink-0" />}
                        <span className="truncate">{t.title}</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleTogglePinThread(t.id);
                          }}
                          className={`hover:text-amber-300 ${t.pinned ? 'text-amber-400' : 'text-zinc-600'}`}
                          title="Pin thread"
                        >
                          <Pin className="w-2.5 h-2.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteThread(t.id);
                          }}
                          className="text-zinc-600 hover:text-rose-400"
                          title="Delete thread"
                        >
                          <Trash2 className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    );
                  })}
              </div>
              {threads.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowThreadsBar((v) => !v)}
                  className="text-[10px] text-zinc-500 hover:text-zinc-300"
                >
                  {showThreadsBar ? `${threads.length} threads` : `Show (${threads.length})`}
                </button>
              )}
            </div>
          )}

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              {running && <Loader2 className="w-3.5 h-3.5 text-indigo-400 animate-spin" />}
              <span>{statusLine || tr(lang, 'Salida en vivo', 'Live output')}</span>
            </div>
            {output && (
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(output);
                  onNotify(tr(lang, 'Copiado al portapapeles.', 'Copied to clipboard.'), 'success');
                }}
                className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-200 flex items-center gap-1.5"
              >
                <Copy className="w-3 h-3" />
                {tr(lang, 'Copiar', 'Copy')}
              </button>
            )}
          </div>

          {progress !== null && (
            <div className="h-2 rounded-full bg-zinc-900 overflow-hidden border border-zinc-800">
              <div
                className="h-full bg-gradient-to-r from-indigo-500 to-purple-500 transition-all duration-300"
                style={{ width: `${Math.min(100, Math.max(5, progress))}%` }}
              />
            </div>
          )}

          {resultArtifact?.type === 'model3d' && resultArtifact.assetUrl && (
            <ModelViewer3D
              assetUrl={resultArtifact.assetUrl}
              filePath={resultArtifact.filePath}
              title={resultArtifact.title}
              heightClass="h-[400px]"
            />
          )}

          {resultArtifact?.type === 'audio' && resultArtifact.assetUrl && (
            <AudioPlayerCard
              assetUrl={resultArtifact.assetUrl}
              filePath={resultArtifact.filePath}
              title={resultArtifact.title}
            />
          )}

          {resultArtifact?.type === 'ui' && resultArtifact.content && (
            <div className="rounded-xl border border-cyan-500/30 overflow-hidden bg-[#07090e]">
              <div className="px-3 py-1.5 bg-cyan-500/10 border-b border-cyan-500/20 text-[11px] text-cyan-200 font-medium">
                Vista previa UI Generativa
              </div>
              <iframe
                title={resultArtifact.title}
                srcDoc={resultArtifact.content}
                sandbox="allow-scripts"
                className="w-full h-[380px] bg-[#0b0d12]"
              />
            </div>
          )}

          {/* Multi-turn conversation history with T3-style Fork/Branch per message */}
          {isLlm && activeThread && activeThread.messages.length > 0 && (
            <div className="space-y-3">
              {activeThread.messages.map((msg, idx) => (
                <div
                  key={msg.id}
                  className={`rounded-2xl border p-3.5 space-y-2 ${
                    msg.role === 'user'
                      ? 'bg-indigo-500/10 border-indigo-500/30 ml-8'
                      : 'bg-zinc-950 border-zinc-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[10.5px]">
                    <div className="flex items-center gap-2 text-zinc-400">
                      <span className="font-semibold text-zinc-200">
                        {msg.role === 'user' ? 'You' : msg.provider ? PROVIDERS_META[msg.provider].name : 'AI'}
                      </span>
                      {msg.model && <span className="font-mono text-zinc-500">{msg.model}</span>}
                      {msg.effort && (
                        <span className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-400">
                          {msg.effort}
                        </span>
                      )}
                      {msg.durationMs && (
                        <span className="font-mono text-emerald-400/80">
                          {(msg.durationMs / 1000).toFixed(1)}s
                        </span>
                      )}
                      {msg.tokens && (msg.tokens.input > 0 || msg.tokens.output > 0) && (
                        <span className="font-mono text-zinc-500">
                          {msg.tokens.input + msg.tokens.output} tok
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleForkFromMessage(idx)}
                        className="px-2 py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-cyan-300 flex items-center gap-1 transition"
                        title={tr(lang, 'Crear rama desde este mensaje para probar otro modelo', 'Fork branch from this message to try another model')}
                      >
                        <GitBranch className="w-3 h-3" />
                        Fork
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(msg.content);
                          onNotify(tr(lang, 'Mensaje copiado.', 'Message copied.'), 'success');
                        }}
                        className="p-1 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <pre className="text-xs font-mono text-zinc-200 whitespace-pre-wrap leading-relaxed">
                    {msg.content}
                  </pre>
                </div>
              ))}
              {running && output && (
                <div className="rounded-2xl border border-indigo-500/40 bg-zinc-950 p-3.5">
                  <div className="text-[10.5px] text-indigo-300 mb-1.5 flex items-center gap-1.5">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Streaming {meta.name} ({cfg.model})...
                  </div>
                  <pre className="text-xs font-mono text-zinc-200 whitespace-pre-wrap leading-relaxed">
                    {output}
                  </pre>
                </div>
              )}
            </div>
          )}

          {(!isLlm || !activeThread || activeThread.messages.length === 0) && (
            output ? (
              <pre className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4 text-xs font-mono text-zinc-200 whitespace-pre-wrap leading-relaxed">
                {output}
              </pre>
            ) : !resultArtifact ? (
              <div className="h-80 rounded-2xl border border-dashed border-zinc-800 flex flex-col items-center justify-center text-center p-6 text-zinc-500">
                {selectedProvider === 'tripo' ? (
                  <Box className="w-8 h-8 text-zinc-700 mb-2" />
                ) : selectedProvider === 'elevenlabs' ? (
                  <AudioLines className="w-8 h-8 text-zinc-700 mb-2" />
                ) : (
                  <ProviderIcon id={selectedProvider} className="w-8 h-8 text-zinc-700 mb-2" />
                )}
                <p className="text-xs">
                  {tr(
                    lang,
                    `El resultado de ${meta.name} aparecerá aquí en vivo. Puedes cambiar de modelo o hacer Fork en cualquier momento.`,
                    `${meta.name} output will stream here. Switch models or Fork branches anytime.`
                  )}
                </p>
              </div>
            ) : null
          )}
        </div>
      </div>
    </div>
  );
}
