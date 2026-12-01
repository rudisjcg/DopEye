import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Code2,
  Copy,
  Eye,
  LayoutGrid,
  Loader2,
  Monitor,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
  Wand2,
} from 'lucide-react';
import type {
  EffortLevel,
  GenerativeUiItem,
  ProviderConfig,
  ProviderId,
  ProviderStatus,
} from '@shared/types';
import { PROVIDERS_META } from '@shared/providers-meta';
import { ModelSelector } from '../components/ModelSelector';
import { EffortSelector } from '../components/EffortSelector';
import { ProviderBadge } from '../components/ProviderBadge';

interface GenerativeUiViewProps {
  items: GenerativeUiItem[];
  configs: Record<ProviderId, ProviderConfig>;
  statuses: Record<ProviderId, ProviderStatus>;
  workspaceDir: string;
  onItemCreated: (item: GenerativeUiItem) => void;
  onItemDeleted: (id: string) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

const LLM_PROVIDERS: ProviderId[] = ['claude', 'antigravity', 'codex'];

const PRESETS = [
  'Dashboard financiero oscuro con tarjetas KPI animadas, gráfico SVG interactivo y filtro por mes',
  'Reproductor de música futurista con ecualizador animado, playlist interactiva y controles funcionales',
  'Kanban interactivo de tareas con arrastrar/cambiar columna, prioridades y contador de progreso',
];

export function GenerativeUiView({
  items,
  configs,
  statuses,
  workspaceDir,
  onItemCreated,
  onItemDeleted,
  onNotify,
}: GenerativeUiViewProps) {
  const [provider, setProvider] = useState<ProviderId>('claude');
  const [model, setModel] = useState<string>(configs.claude?.model || 'claude-sonnet-5-5');
  const [effort, setEffort] = useState<EffortLevel>(configs.claude?.effort || 'medium');
  const [prompt, setPrompt] = useState('');
  const [generating, setGenerating] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(items[0]?.id ?? null);
  const [viewMode, setViewMode] = useState<'preview' | 'split' | 'code'>('preview');
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');

  const activeItem = items.find((i) => i.id === selectedId) ?? items[0] ?? null;

  const handleProviderChange = (next: ProviderId) => {
    setProvider(next);
    setModel(configs[next]?.model || PROVIDERS_META[next].defaultModel);
  };

  const handleGenerate = async () => {
    if (!prompt.trim()) {
      onNotify('Describe la interfaz o widget que quieres generar.', 'error');
      return;
    }
    if (!statuses[provider]?.connected) {
      onNotify(`${PROVIDERS_META[provider].name} no está conectado aún.`, 'error');
      return;
    }

    setGenerating(true);
    try {
      const res = await window.dopeyes.executeDirect({
        provider,
        taskType: 'code',
        prompt: prompt.trim(),
        workspaceDir,
        generativeUi: true,
        useBrain: true,
        agentName: 'Generador UI',
        agentRole: 'UI Generativa',
        params: { model, effort },
      });
      if (res.generatedUi) {
        onItemCreated(res.generatedUi);
        setSelectedId(res.generatedUi.id);
        onNotify('UI Generativa renderizada en vivo.', 'success');
      } else {
        onNotify('La IA respondió sin bloque HTML renderizable; revisa el texto en la Bóveda.', 'info');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error generando UI', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleDelete = async (id: string) => {
    await window.dopeyes.deleteGenerativeUi(id);
    onItemDeleted(id);
  };

  const viewportWidth =
    viewport === 'mobile' ? 'max-w-[390px]' : viewport === 'tablet' ? 'max-w-[780px]' : 'w-full';

  return (
    <div className="h-full flex flex-col overflow-hidden bg-[#0b0e14]">
      {/* Composer Bar */}
      <div className="px-4 py-3 border-b border-zinc-800/80 bg-[#0e1118] space-y-2.5 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center">
              <LayoutGrid className="w-4 h-4 text-cyan-400" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">UI Generativa en Vivo</h2>
              <p className="text-[11px] text-zinc-400">
                Prototipa widgets, dashboards y componentes interactivos renderizados en sandbox.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={provider}
              onChange={(e) => handleProviderChange(e.target.value as ProviderId)}
              className="bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1 text-xs text-zinc-200 outline-none"
            >
              {LLM_PROVIDERS.map((pid) => (
                <option key={pid} value={pid}>
                  {PROVIDERS_META[pid].name} {statuses[pid]?.connected ? '●' : '○'}
                </option>
              ))}
            </select>

            <ModelSelector
              provider={provider}
              config={configs[provider]}
              value={model}
              onChange={setModel}
              compact
            />

            <EffortSelector value={effort} onChange={setEffort} compact />
          </div>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleGenerate();
            }}
            placeholder="Describe una interfaz interactiva, gráfico, panel o componente..."
            className="flex-1 bg-zinc-950 border border-zinc-800 focus:border-cyan-500 rounded-xl px-3.5 py-2 text-xs text-zinc-100 outline-none"
          />
          <button
            type="button"
            disabled={generating}
            onClick={() => void handleGenerate()}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-600 to-indigo-600 hover:from-cyan-500 hover:to-indigo-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 transition"
          >
            {generating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Wand2 className="w-3.5 h-3.5" />
            )}
            {generating ? 'Generando...' : 'Generar UI'}
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPrompt(p)}
              className="text-[10.5px] px-2.5 py-0.5 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-zinc-200 truncate max-w-[300px]"
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {/* Main Split: History + Sandbox Canvas */}
      <div className="flex-1 grid grid-cols-12 min-h-0">
        {/* Saved UIs */}
        <div className="col-span-3 border-r border-zinc-800/80 overflow-y-auto p-2.5 space-y-2 bg-[#0c0f15]">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 px-1">
            Lienzos ({items.length})
          </div>
          {items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-800 p-4 text-center text-[11px] text-zinc-500">
              Cualquier bloque HTML/SVG generado por tus agentes también aparecerá aquí automáticamente.
            </div>
          ) : (
            items.map((item) => {
              const active = activeItem?.id === item.id;
              return (
                <div
                  key={item.id}
                  onClick={() => setSelectedId(item.id)}
                  className={`rounded-xl p-2.5 border cursor-pointer group transition ${
                    active
                      ? 'bg-cyan-500/10 border-cyan-500/40'
                      : 'bg-zinc-900/40 border-zinc-800/80 hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="text-xs font-medium text-zinc-100 line-clamp-2">{item.title}</div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDelete(item.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 text-zinc-500 hover:text-rose-400 p-0.5"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between">
                    <ProviderBadge id={item.provider} size="xs" />
                    <span className="text-[9.5px] font-mono text-zinc-500 truncate max-w-[90px]">
                      {item.model}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Live Canvas */}
        <div className="col-span-9 flex flex-col min-h-0">
          {!activeItem ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
              <motion.div
                animate={{ rotate: [0, 8, -8, 0] }}
                transition={{ repeat: Infinity, duration: 5 }}
                className="w-14 h-14 rounded-2xl bg-cyan-500/10 border border-cyan-500/25 flex items-center justify-center mb-3"
              >
                <Sparkles className="w-7 h-7 text-cyan-400" />
              </motion.div>
              <p className="text-sm font-medium text-zinc-200">Lienzo de UI Generativa listo</p>
              <p className="text-xs text-zinc-500 mt-1 max-w-md">
                Pide un dashboard, calculadora, mapa interactivo o componente visual arriba y
                interactúa con él en tiempo real.
              </p>
            </div>
          ) : (
            <>
              {/* Toolbar */}
              <div className="px-3.5 py-2 border-b border-zinc-800/80 bg-zinc-900/50 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-1 bg-zinc-950 border border-zinc-800 rounded-lg p-0.5 text-[11px]">
                  {(
                    [
                      ['preview', 'Vista previa', <Eye key="e" className="w-3 h-3" />],
                      ['split', 'Dividido', <LayoutGrid key="s" className="w-3 h-3" />],
                      ['code', 'Código', <Code2 key="c" className="w-3 h-3" />],
                    ] as const
                  ).map(([mode, label, icon]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setViewMode(mode)}
                      className={`px-2 py-1 rounded flex items-center gap-1 transition ${
                        viewMode === mode ? 'bg-cyan-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {icon}
                      {label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  {viewMode !== 'code' && (
                    <div className="flex items-center gap-0.5 bg-zinc-950 border border-zinc-800 rounded-lg p-0.5">
                      <button
                        type="button"
                        onClick={() => setViewport('desktop')}
                        className={`p-1 rounded ${viewport === 'desktop' ? 'bg-zinc-800 text-white' : 'text-zinc-500'}`}
                        title="Escritorio"
                      >
                        <Monitor className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewport('tablet')}
                        className={`p-1 rounded ${viewport === 'tablet' ? 'bg-zinc-800 text-white' : 'text-zinc-500'}`}
                        title="Tablet"
                      >
                        <Tablet className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewport('mobile')}
                        className={`p-1 rounded ${viewport === 'mobile' ? 'bg-zinc-800 text-white' : 'text-zinc-500'}`}
                        title="Móvil"
                      >
                        <Smartphone className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(activeItem.html);
                      onNotify('HTML copiado al portapapeles.', 'success');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-200 flex items-center gap-1"
                  >
                    <Copy className="w-3 h-3" />
                    Copiar HTML
                  </button>
                </div>
              </div>

              {/* Render Area */}
              <div
                className={`flex-1 min-h-0 grid ${
                  viewMode === 'split' ? 'grid-cols-2' : 'grid-cols-1'
                }`}
              >
                {viewMode !== 'code' && (
                  <div className="h-full overflow-auto bg-[#07090e] p-3 flex justify-center">
                    <iframe
                      title={activeItem.title}
                      srcDoc={activeItem.html}
                      sandbox="allow-scripts"
                      className={`${viewportWidth} h-full min-h-[420px] rounded-xl border border-zinc-800 bg-[#0b0d12] transition-all duration-300`}
                    />
                  </div>
                )}
                {viewMode !== 'preview' && (
                  <pre className="h-full overflow-auto p-4 bg-[#090b10] border-l border-zinc-800 text-[11.5px] font-mono text-zinc-300 whitespace-pre-wrap">
                    {activeItem.html}
                  </pre>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
