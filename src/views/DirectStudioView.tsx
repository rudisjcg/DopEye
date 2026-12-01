import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  AudioLines,
  Box,
  Brain,
  Copy,
  Image as ImageIcon,
  LayoutGrid,
  Loader2,
  Play,
  RefreshCw,
  Square,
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
} from '@shared/types';
import { PROVIDER_ORDER, PROVIDERS_META } from '@shared/providers-meta';
import { ProviderIcon } from '../components/ProviderBadge';
import { ModelSelector } from '../components/ModelSelector';
import { EffortSelector } from '../components/EffortSelector';
import { UsageInlinePill } from '../components/UsagePanel';
import { ModelViewer3D } from '../components/ModelViewer3D';
import { AudioPlayerCard } from '../components/AudioPlayerCard';

interface DirectStudioViewProps {
  selectedProvider: ProviderId;
  onSelectProvider: (id: ProviderId) => void;
  configs: Record<ProviderId, ProviderConfig>;
  statuses: Record<ProviderId, ProviderStatus>;
  usage: Record<ProviderId, ProviderUsageSummary>;
  extensions: ExtensionsState;
  brain: ProjectBrain | null;
  workspaceDir: string;
  latestStreamEvent: StreamEvent | null;
  onArtifactCreated: (art: Artifact) => void;
  onOpenConnections: () => void;
  onModelChange: (id: ProviderId, model: string) => Promise<void>;
  onEffortChange: (id: ProviderId, effort: EffortLevel) => Promise<void>;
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
  latestStreamEvent,
  onArtifactCreated,
  onOpenConnections,
  onModelChange,
  onEffortChange,
  onNotify,
}: DirectStudioViewProps) {
  const [prompt, setPrompt] = useState('');
  const [systemPrompt, setSystemPrompt] = useState('');
  const [llmMode, setLlmMode] = useState<'chat' | 'code'>('code');
  const [generativeUi, setGenerativeUi] = useState(false);
  const [useBrain, setUseBrain] = useState(true);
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
    selectedProvider === 'codex';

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
    setActiveRunId(runId);
    setRunning(true);
    setOutput('');
    setStatusLine(`Iniciando ${meta.name} (${cfg.model})...`);
    setProgress(selectedProvider === 'tripo' || selectedProvider === 'elevenlabs' ? 5 : null);
    setResultArtifact(null);

    let taskType: TaskType = llmMode;
    if (selectedProvider === 'tripo') taskType = tripoMode;
    if (selectedProvider === 'elevenlabs') taskType = elevenMode;

    const voiceObj = voices.find((v) => v.voice_id === selectedVoiceId);

    try {
      const res = await window.dopeyes.executeDirect({
        runId,
        provider: selectedProvider,
        taskType,
        prompt: prompt.trim() || '3D model from reference image',
        systemPrompt: systemPrompt.trim() || undefined,
        workspaceDir,
        skillIds: isLlm ? selectedSkillIds : undefined,
        useBrain: isLlm ? useBrain : false,
        generativeUi: isLlm ? generativeUi : false,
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
      setOutput(res.output || output);
      if (res.artifacts.length > 0) {
        setResultArtifact(res.artifacts[0]);
        onArtifactCreated(res.artifacts[0]);
      }
      setStatusLine(
        `Completado (${res.model})${res.brainHits ? ` · ${res.brainHits} símbolos del Cerebro` : ''}`
      );
      onNotify(`${meta.name} completó la tarea.`, 'success');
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

        {/* Output */}
        <div className="lg:col-span-7 overflow-y-auto p-5 space-y-4 bg-[#0c0f15]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              {running && <Loader2 className="w-3.5 h-3.5 text-indigo-400 animate-spin" />}
              <span>{statusLine || 'Salida en vivo'}</span>
            </div>
            {output && (
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(output);
                  onNotify('Copiado al portapapeles.', 'success');
                }}
                className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-200 flex items-center gap-1.5"
              >
                <Copy className="w-3 h-3" />
                Copiar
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

          {output ? (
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
              <p className="text-xs">El resultado de {meta.name} aparecerá aquí en vivo.</p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
