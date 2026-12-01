import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Brain,
  ChevronRight,
  FileCode2,
  FolderOpen,
  FolderPlus,
  GitFork,
  List,
  Loader2,
  Network,
  Search,
  Sparkles,
  Zap,
} from 'lucide-react';
import type { BrainQueryResult, ProjectBrain } from '@shared/types';
import { BrainNeuralGraph } from '../components/BrainNeuralGraph';

interface ProjectBrainViewProps {
  brain: ProjectBrain | null;
  workspaceDir: string;
  recentWorkspaces: string[];
  generating: boolean;
  onPickWorkspace: () => Promise<void>;
  onSwitchWorkspace: (dir: string) => Promise<void>;
  onGenerateBrain: () => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function ProjectBrainView({
  brain,
  workspaceDir,
  recentWorkspaces,
  generating,
  onPickWorkspace,
  onSwitchWorkspace,
  onGenerateBrain,
  onNotify,
}: ProjectBrainViewProps) {
  const [tab, setTab] = useState<'graph' | 'list' | 'threads' | 'query'>('graph');
  const [search, setSearch] = useState('');
  const [queryText, setQueryText] = useState('');
  const [queryResult, setQueryResult] = useState<BrainQueryResult | null>(null);
  const [querying, setQuerying] = useState(false);

  const handleTestQuery = async () => {
    if (!queryText.trim()) return;
    setQuerying(true);
    try {
      const res = await window.dopeyes.queryProjectBrain(queryText.trim(), workspaceDir);
      setQueryResult(res);
      if (!res) onNotify('Primero genera el Cerebro del Proyecto.', 'error');
    } finally {
      setQuerying(false);
    }
  };

  const filteredThreads = (brain?.threads ?? []).filter((t) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      t.entrySymbol.toLowerCase().includes(q) ||
      t.filePath.toLowerCase().includes(q) ||
      t.chain.some((c) => c.symbol.toLowerCase().includes(q))
    );
  });

  const filteredFiles = (brain?.files ?? []).filter((f) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      f.path.toLowerCase().includes(q) ||
      f.symbols.some((s) => s.name.toLowerCase().includes(q))
    );
  });

  const projectName = workspaceDir.split(/[/\\]/).filter(Boolean).pop() || workspaceDir;

  return (
    <div className="h-full flex flex-col overflow-hidden bg-[#060a09]">
      {/* Header with Project Connection + Generate Brain */}
      <div className="px-4 py-3 border-b border-emerald-500/20 bg-[#08100d] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center shrink-0">
            <Brain className={`w-5 h-5 text-emerald-400 ${generating ? 'animate-pulse' : ''}`} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-bold text-white">Cerebro del Proyecto</h2>
              <span className="text-[10.5px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 truncate max-w-[200px]">
                {projectName}
              </span>
              {brain && (
                <span className="text-[10px] font-mono text-cyan-300/80">
                  {brain.totalSymbols} neuronas · {brain.threads.length} hilos
                </span>
              )}
            </div>
            <p className="text-[10.5px] font-mono text-zinc-500 truncate" title={workspaceDir}>
              {workspaceDir}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void onPickWorkspace()}
            className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-emerald-500/30 text-xs font-medium text-emerald-200 flex items-center gap-1.5 transition"
          >
            <FolderPlus className="w-3.5 h-3.5 text-emerald-400" />
            Conectar Proyecto
          </button>

          {brain && (
            <button
              type="button"
              onClick={() => window.dopeyes.openPathInExplorer(brain.brainFilePath)}
              className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs text-zinc-300 flex items-center gap-1.5"
              title="Abrir .dopeyes/brain.json"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              brain.json
            </button>
          )}

          <button
            type="button"
            disabled={generating}
            onClick={() => void onGenerateBrain()}
            className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-emerald-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-lg shadow-emerald-600/20 transition"
          >
            {generating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Zap className="w-3.5 h-3.5" />
            )}
            {brain ? 'Regenerar Cerebro' : 'Generar Cerebro'}
          </button>
        </div>
      </div>

      {!brain ? (
        <div className="flex-1 relative flex flex-col items-center justify-center p-8 text-center overflow-hidden bg-[#040a08]">
          <div
            className="absolute inset-0 pointer-events-none opacity-25"
            style={{
              backgroundImage:
                'linear-gradient(rgba(16,185,129,0.12) 1px, transparent 1px), linear-gradient(90deg, rgba(16,185,129,0.12) 1px, transparent 1px)',
              backgroundSize: '32px 32px',
            }}
          />
          <div className="relative z-10 max-w-lg space-y-4">
            <motion.div
              animate={{ scale: [1, 1.07, 1] }}
              transition={{ repeat: Infinity, duration: 2.6 }}
              className="w-16 h-16 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center shadow-xl shadow-emerald-500/20"
            >
              <Brain className="w-8 h-8 text-emerald-400" />
            </motion.div>

            <div>
              <h3 className="text-base font-bold text-white">
                Conecta tu carpeta de proyecto y genera su Cerebro Neural
              </h3>
              <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                Carpeta conectada actualmente:{' '}
                <code className="text-emerald-300 bg-emerald-500/10 px-1.5 py-0.5 rounded">
                  {workspaceDir}
                </code>
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => void onPickWorkspace()}
                className="px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-emerald-500/40 text-emerald-200 text-xs font-semibold flex items-center gap-2 transition"
              >
                <FolderPlus className="w-4 h-4 text-emerald-400" />
                Elegir otra carpeta de proyecto
              </button>
              <button
                type="button"
                disabled={generating}
                onClick={() => void onGenerateBrain()}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 text-white text-xs font-semibold flex items-center gap-2 shadow-xl shadow-emerald-600/25 transition"
              >
                {generating ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Brain className="w-4 h-4" />
                )}
                Generar Cerebro de "{projectName}"
              </button>
            </div>

            {recentWorkspaces.length > 1 && (
              <div className="pt-3 border-t border-zinc-800/80">
                <div className="text-[10px] uppercase tracking-wider text-zinc-500 mb-2">
                  Proyectos recientes
                </div>
                <div className="flex flex-wrap justify-center gap-1.5">
                  {recentWorkspaces.map((dir) => (
                    <button
                      key={dir}
                      type="button"
                      onClick={() => void onSwitchWorkspace(dir)}
                      className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 text-zinc-300"
                    >
                      {dir.split(/[/\\]/).filter(Boolean).pop() || dir}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-0">
          {/* View Mode Bar: Grafo Matrix / Lista / Hilos / Probar Consulta */}
          <div className="px-4 py-2 border-b border-emerald-500/15 bg-[#07110e] flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex rounded-lg bg-[#040a08] border border-emerald-500/25 p-0.5 text-xs">
              {(
                [
                  ['graph', 'Cerebro Matrix (Nodos)', <Network key="g" className="w-3.5 h-3.5" />],
                  ['list', 'Lista', <List key="l" className="w-3.5 h-3.5" />],
                  ['threads', 'Hilos de Funciones', <GitFork key="t" className="w-3.5 h-3.5" />],
                  ['query', 'Simular Consulta', <Sparkles key="q" className="w-3.5 h-3.5" />],
                ] as const
              ).map(([id, label, icon]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`px-2.5 py-1 rounded-md flex items-center gap-1.5 transition ${
                    tab === id
                      ? 'bg-emerald-600/85 text-white shadow-sm'
                      : 'text-emerald-300/65 hover:text-emerald-100'
                  }`}
                >
                  {icon}
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 flex-1 max-w-xs justify-end">
              {tab !== 'query' && (
                <div className="relative w-full">
                  <Search className="w-3.5 h-3.5 text-emerald-500/60 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar neurona, función o archivo..."
                    className="w-full bg-[#040a08] border border-emerald-500/25 focus:border-emerald-400 rounded-lg pl-8 pr-2.5 py-1 text-xs text-emerald-100 placeholder:text-emerald-500/40 outline-none"
                  />
                </div>
              )}
            </div>
          </div>

          {/* 1. NEURAL MATRIX GRAPH VIEW */}
          {tab === 'graph' && (
            <div className="flex-1 min-h-0">
              <BrainNeuralGraph
                brain={brain}
                search={search}
                workspaceDir={workspaceDir}
              />
            </div>
          )}

          {/* 2. LIST VIEW */}
          {tab === 'list' && (
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-[#060c0a]">
              <div className="flex flex-wrap items-center gap-1.5 pb-1">
                {brain.stack.map((tech) => (
                  <span
                    key={tech}
                    className="text-[10.5px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                  >
                    {tech}
                  </span>
                ))}
                <span className="text-[11px] text-zinc-500 ml-1">
                  {filteredFiles.length} archivos · {brain.totalLines.toLocaleString()} líneas
                </span>
              </div>

              <div className="rounded-xl border border-emerald-500/20 overflow-hidden bg-[#08110e]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#050c0a] text-[10.5px] uppercase font-mono text-emerald-400/70 border-b border-emerald-500/20">
                    <tr>
                      <th className="px-3 py-2">Archivo</th>
                      <th className="px-3 py-2">Lenguaje</th>
                      <th className="px-3 py-2">Líneas</th>
                      <th className="px-3 py-2">Funciones / Símbolos</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-emerald-500/10">
                    {filteredFiles.slice(0, 120).map((f) => (
                      <tr
                        key={f.path}
                        onClick={() =>
                          window.dopeyes.openPathInExplorer(`${workspaceDir}/${f.path}`)
                        }
                        className="hover:bg-emerald-500/5 cursor-pointer transition"
                      >
                        <td className="px-3 py-2 font-mono text-emerald-100 whitespace-nowrap">
                          <span className="flex items-center gap-1.5">
                            <FileCode2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            {f.path}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-zinc-400">
                          {f.language}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-zinc-400">
                          {f.lines}
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex flex-wrap gap-1">
                            {f.symbols.slice(0, 8).map((s) => (
                              <span
                                key={s.id}
                                title={`${s.kind} · línea ${s.line}\n${s.signature}`}
                                className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-black/50 border border-emerald-500/20 text-emerald-200"
                              >
                                {s.name}
                                <span className="text-emerald-500/60 ml-1">:{s.line}</span>
                              </span>
                            ))}
                            {f.symbols.length === 0 && (
                              <span className="text-[10.5px] text-zinc-600">—</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 3. FUNCTION THREADS VIEW */}
          {tab === 'threads' && (
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-[#060c0a]">
              {filteredThreads.length === 0 ? (
                <div className="text-xs text-zinc-500 text-center py-8">
                  No se encontraron hilos de funciones con ese filtro.
                </div>
              ) : (
                filteredThreads.map((thread) => (
                  <motion.div
                    key={thread.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="rounded-xl border border-emerald-500/20 bg-[#08120f] p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <GitFork className="w-4 h-4 text-emerald-400" />
                        <span className="text-xs font-bold text-emerald-100 font-mono">
                          {thread.entrySymbol}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 uppercase">
                          {thread.entryKind}
                        </span>
                      </div>
                      <span className="text-[10px] font-mono text-zinc-500">
                        {thread.filePath}:{thread.line}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {thread.chain.map((node, idx) => (
                        <React.Fragment key={`${node.symbol}-${idx}`}>
                          <div
                            className={`px-2 py-1 rounded-lg border text-[11px] font-mono ${
                              idx === 0
                                ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-100'
                                : 'bg-black/40 border-emerald-500/20 text-zinc-300'
                            }`}
                            title={`${node.filePath}:${node.line}`}
                          >
                            {node.symbol}
                            <span className="text-[9px] text-emerald-500/70 ml-1">:{node.line}</span>
                          </div>
                          {idx < thread.chain.length - 1 && (
                            <ChevronRight className="w-3.5 h-3.5 text-emerald-500/50 shrink-0" />
                          )}
                        </React.Fragment>
                      ))}
                    </div>
                  </motion.div>
                ))
              )}
            </div>
          )}

          {/* 4. QUERY SIMULATOR */}
          {tab === 'query' && (
            <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-[#060c0a]">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={queryText}
                  onChange={(e) => setQueryText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleTestQuery();
                  }}
                  placeholder="Prueba una tarea (ej: 'orquestar misiones', 'autenticar claude', 'renderizar 3d')..."
                  className="flex-1 bg-[#040a08] border border-emerald-500/30 focus:border-emerald-400 rounded-xl px-3.5 py-2 text-xs text-emerald-100 outline-none"
                />
                <button
                  type="button"
                  disabled={querying}
                  onClick={() => void handleTestQuery()}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Consultar Cerebro
                </button>
              </div>

              {queryResult && (
                <div className="space-y-2.5">
                  <div className="text-xs text-emerald-300 font-medium">
                    Contexto recuperado automáticamente ({queryResult.matchedSymbols.length} símbolos ·{' '}
                    {queryResult.relevantFiles.length} archivos):
                  </div>
                  <pre className="rounded-xl border border-emerald-500/25 bg-[#030806] p-4 text-[11px] font-mono text-emerald-200/90 whitespace-pre-wrap max-h-[420px] overflow-y-auto leading-relaxed">
                    {queryResult.contextText}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
