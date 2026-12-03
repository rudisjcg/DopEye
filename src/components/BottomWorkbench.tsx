import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bug,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FolderOpen,
  Globe,
  Loader2,
  Maximize2,
  Minimize2,
  Network,
  Plus,
  RefreshCw,
  ScrollText,
  Square,
  Terminal as TerminalIcon,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BottomPanelTab,
  OutputChannel,
  OutputLogLine,
  PortEntry,
  ProblemsSnapshot,
  TerminalSessionInfo,
} from '@shared/types';

interface BottomWorkbenchProps {
  open: boolean;
  activeTab: BottomPanelTab;
  height: number;
  maximized: boolean;
  workspaceDir: string;
  problems: ProblemsSnapshot | null;
  scanningProblems: boolean;
  outputLogs: OutputLogLine[];
  ports: PortEntry[];
  loadingPorts: boolean;
  onSelectTab: (tab: BottomPanelTab) => void;
  onClose: () => void;
  onToggleMaximize: () => void;
  onStartResize: () => void;
  onScanProblems: () => Promise<void>;
  onClearOutput: () => Promise<void>;
  onRefreshPorts: () => Promise<void>;
  onOpenPortInWebView: (url: string, label: string) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

interface DebugHistoryItem {
  id: string;
  command: string;
  output: string;
  ok: boolean;
  timestamp: string;
}

const OUTPUT_CHANNELS: Array<OutputChannel | 'Todos'> = [
  'Todos',
  'Main',
  'Orquestador',
  'Cerebro',
  'CLIs',
  'CodeSampler',
  'Terminal',
];

const QUICK_TERM_COMMANDS = [
  'git status',
  'pnpm run typecheck',
  'pnpm run dev',
  'claude auth status',
];

const QUICK_DEBUG_COMMANDS = ['help', 'status', 'memory', 'brain', 'ports', 'missions', 'gc'];

export function BottomWorkbench({
  open,
  activeTab,
  height,
  maximized,
  workspaceDir,
  problems,
  scanningProblems,
  outputLogs,
  ports,
  loadingPorts,
  onSelectTab,
  onClose,
  onToggleMaximize,
  onStartResize,
  onScanProblems,
  onClearOutput,
  onRefreshPorts,
  onOpenPortInWebView,
  onNotify,
}: BottomWorkbenchProps) {
  // Terminal state
  const [terminals, setTerminals] = useState<TerminalSessionInfo[]>([]);
  const [activeTermId, setActiveTermId] = useState<string | null>(null);
  const [termBuffers, setTermBuffers] = useState<Record<string, string>>({});
  const [termInput, setTermInput] = useState('');
  const [termHistory, setTermHistory] = useState<string[]>([]);
  const [termHistIdx, setTermHistIdx] = useState<number>(-1);
  const termEndRef = useRef<HTMLDivElement | null>(null);

  // Output state
  const [outputFilter, setOutputFilter] = useState<OutputChannel | 'Todos'>('Todos');
  const outputEndRef = useRef<HTMLDivElement | null>(null);

  // Problems filter
  const [problemFilter, setProblemFilter] = useState('');

  // Debug console state
  const [debugInput, setDebugInput] = useState('');
  const [debugHistory, setDebugHistory] = useState<DebugHistoryItem[]>([
    {
      id: 'init',
      command: 'help',
      ok: true,
      timestamp: new Date().toISOString(),
      output: 'Debug Console listo. Escribe "help", "memory", "status", "brain", "ports" o "gc".',
    },
  ]);
  const debugEndRef = useRef<HTMLDivElement | null>(null);

  // Subscribe to real terminal stdout/stderr
  useEffect(() => {
    const offData = window.dopeyes.onTerminalData((ev) => {
      setTermBuffers((prev) => {
        const cur = prev[ev.sessionId] ?? '';
        const next = (cur + ev.data).slice(-45000);
        return { ...prev, [ev.sessionId]: next };
      });
    });
    const offExit = window.dopeyes.onTerminalExit((ev) => {
      setTerminals((prev) =>
        prev.map((t) => (t.id === ev.sessionId ? { ...t, running: false } : t))
      );
    });
    return () => {
      offData();
      offExit();
    };
  }, []);

  // Auto-create first terminal when user opens Terminal tab
  useEffect(() => {
    if (open && activeTab === 'terminal' && terminals.length === 0) {
      void handleCreateTerminal('powershell');
    }
  }, [open, activeTab]);

  // Auto-refresh ports when switching to Ports tab
  useEffect(() => {
    if (open && activeTab === 'ports') {
      void onRefreshPorts();
    }
  }, [open, activeTab]);

  // Auto-scroll terminal / output / debug
  useEffect(() => {
    if (activeTab === 'terminal') termEndRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [termBuffers, activeTermId, activeTab]);

  useEffect(() => {
    if (activeTab === 'output') outputEndRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [outputLogs, activeTab]);

  useEffect(() => {
    if (activeTab === 'debug') debugEndRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [debugHistory, activeTab]);

  const handleCreateTerminal = async (shell: 'powershell' | 'cmd') => {
    const info = await window.dopeyes.createTerminal({ shell, cwd: workspaceDir });
    setTerminals((prev) => [...prev, info]);
    setActiveTermId(info.id);
  };

  const handleSendTermCommand = async (raw?: string) => {
    const cmd = (raw ?? termInput).trim();
    if (!cmd) return;
    let targetId = activeTermId;
    if (!targetId) {
      const info = await window.dopeyes.createTerminal({ shell: 'powershell', cwd: workspaceDir });
      setTerminals((prev) => [...prev, info]);
      setActiveTermId(info.id);
      targetId = info.id;
    }
    await window.dopeyes.writeTerminal(targetId, cmd);
    setTermHistory((prev) => [cmd, ...prev.slice(0, 49)]);
    setTermHistIdx(-1);
    if (!raw) setTermInput('');
  };

  const handleKillTerminal = async (id: string) => {
    await window.dopeyes.killTerminal(id);
    setTerminals((prev) => {
      const next = prev.filter((t) => t.id !== id);
      if (activeTermId === id) {
        setActiveTermId(next[next.length - 1]?.id ?? null);
      }
      return next;
    });
  };

  const handleRunDebug = async (raw?: string) => {
    const cmd = (raw ?? debugInput).trim();
    if (!cmd) return;
    if (cmd.toLowerCase() === 'clear') {
      setDebugHistory([]);
      setDebugInput('');
      return;
    }
    const res = await window.dopeyes.evalDebugCommand(cmd);
    setDebugHistory((prev) => [
      ...prev.slice(-40),
      {
        id: crypto.randomUUID(),
        command: cmd,
        output: res.output,
        ok: res.ok,
        timestamp: res.timestamp,
      },
    ]);
    if (!raw) setDebugInput('');
  };

  if (!open) return null;

  const filteredOutput = outputLogs.filter(
    (l) => outputFilter === 'Todos' || l.channel === outputFilter
  );

  const filteredProblems = (problems?.items ?? []).filter((p) => {
    if (!problemFilter.trim()) return true;
    const q = problemFilter.toLowerCase();
    return (
      p.file.toLowerCase().includes(q) ||
      p.message.toLowerCase().includes(q) ||
      (p.code ?? '').toLowerCase().includes(q)
    );
  });

  const tabs: Array<{ id: BottomPanelTab; label: string; icon: React.ReactNode; badge?: string | number; badgeTone?: 'red' | 'indigo' | 'zinc' }> = [
    {
      id: 'problems',
      label: 'PROBLEMS',
      icon: <AlertCircle className="w-3.5 h-3.5" />,
      badge: problems ? problems.items.length : undefined,
      badgeTone: problems && problems.errors > 0 ? 'red' : 'zinc',
    },
    {
      id: 'output',
      label: 'OUTPUT',
      icon: <ScrollText className="w-3.5 h-3.5" />,
      badge: outputLogs.length > 0 ? outputLogs.length : undefined,
      badgeTone: 'zinc',
    },
    {
      id: 'debug',
      label: 'DEBUG CONSOLE',
      icon: <Bug className="w-3.5 h-3.5" />,
    },
    {
      id: 'terminal',
      label: 'TERMINAL',
      icon: <TerminalIcon className="w-3.5 h-3.5" />,
      badge: terminals.filter((t) => t.running).length || undefined,
      badgeTone: 'indigo',
    },
    {
      id: 'ports',
      label: 'PORTS',
      icon: <Network className="w-3.5 h-3.5" />,
      badge: ports.length > 0 ? ports.length : undefined,
      badgeTone: 'indigo',
    },
  ];

  return (
    <div
      style={{ height: maximized ? '68vh' : `${height}px` }}
      className="shrink-0 border-t border-zinc-800 bg-[#0b0e14] flex flex-col select-none"
    >
      {/* Top Resize Handle */}
      {!maximized && (
        <div
          onMouseDown={onStartResize}
          className="h-1 bg-transparent hover:bg-indigo-500/70 cursor-row-resize transition shrink-0"
          title="Arrastra para redimensionar el panel inferior"
        />
      )}

      {/* VS Code Tab Bar */}
      <div className="h-9 px-3 border-b border-zinc-800/80 bg-[#0e1118] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1 overflow-x-auto">
          {tabs.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectTab(t.id)}
                className={`px-2.5 py-1.5 text-[10.5px] font-semibold tracking-wider flex items-center gap-1.5 border-b-2 transition whitespace-nowrap ${
                  active
                    ? 'border-indigo-400 text-white'
                    : 'border-transparent text-zinc-500 hover:text-zinc-200'
                }`}
              >
                {t.icon}
                {t.label}
                {t.badge !== undefined && (
                  <span
                    className={`text-[9.5px] px-1.5 py-0.2 rounded-full ${
                      t.badgeTone === 'red'
                        ? 'bg-rose-500/20 text-rose-300'
                        : t.badgeTone === 'indigo'
                          ? 'bg-indigo-500/20 text-indigo-300'
                          : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Right Panel Controls */}
        <div className="flex items-center gap-1 shrink-0">
          {activeTab === 'terminal' && (
            <>
              <button
                type="button"
                onClick={() => void handleCreateTerminal('powershell')}
                className="px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-[10.5px] text-zinc-200 flex items-center gap-1"
                title="Nueva terminal PowerShell"
              >
                <Plus className="w-3 h-3" />
                PS
              </button>
              <button
                type="button"
                onClick={() => void handleCreateTerminal('cmd')}
                className="px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-[10.5px] text-zinc-200 flex items-center gap-1"
                title="Nueva terminal CMD"
              >
                <Plus className="w-3 h-3" />
                CMD
              </button>
            </>
          )}

          {activeTab === 'problems' && (
            <button
              type="button"
              disabled={scanningProblems}
              onClick={() => void onScanProblems()}
              className="px-2 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-[10.5px] text-white flex items-center gap-1"
            >
              {scanningProblems ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <RefreshCw className="w-3 h-3" />
              )}
              Escanear (tsc)
            </button>
          )}

          {activeTab === 'output' && (
            <>
              <select
                value={outputFilter}
                onChange={(e) => setOutputFilter(e.target.value as OutputChannel | 'Todos')}
                className="bg-zinc-900 border border-zinc-800 rounded px-2 py-0.5 text-[11px] text-zinc-200 outline-none"
              >
                {OUTPUT_CHANNELS.map((ch) => (
                  <option key={ch} value={ch}>
                    {ch}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void onClearOutput()}
                className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-white"
                title="Limpiar Output"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          {activeTab === 'ports' && (
            <button
              type="button"
              disabled={loadingPorts}
              onClick={() => void onRefreshPorts()}
              className="px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-[10.5px] text-zinc-200 flex items-center gap-1"
            >
              <RefreshCw className={`w-3 h-3 ${loadingPorts ? 'animate-spin' : ''}`} />
              Escanear puertos
            </button>
          )}

          <button
            type="button"
            onClick={onToggleMaximize}
            className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-white"
            title={maximized ? 'Restaurar tamaño' : 'Maximizar panel'}
          >
            {maximized ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-white"
            title="Cerrar panel (Ctrl+`)"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Panel Body */}
      <div className="flex-1 min-h-0 overflow-hidden select-text">
        {/* 1. PROBLEMS */}
        {activeTab === 'problems' && (
          <div className="h-full flex flex-col">
            <div className="px-3 py-1.5 border-b border-zinc-800/60 flex items-center justify-between gap-2 bg-zinc-950/60 shrink-0">
              <input
                type="text"
                value={problemFilter}
                onChange={(e) => setProblemFilter(e.target.value)}
                placeholder="Filtrar problemas por archivo, código TS o mensaje..."
                className="flex-1 bg-transparent text-xs text-zinc-200 placeholder:text-zinc-600 outline-none"
              />
              {problems && (
                <span className="text-[10.5px] text-zinc-500 font-mono">
                  {problems.ranCommand} · {problems.durationMs}ms
                </span>
              )}
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1 font-mono text-xs">
              {!problems ? (
                <div className="h-full flex flex-col items-center justify-center text-zinc-500 gap-2">
                  <p className="text-xs font-sans">
                    Presiona <strong>Escanear (tsc)</strong> para analizar errores y advertencias del proyecto.
                  </p>
                </div>
              ) : filteredProblems.length === 0 ? (
                <div className="h-full flex items-center justify-center text-emerald-400 text-xs font-sans">
                  Sin problemas detectados en {problems.workspaceDir}
                </div>
              ) : (
                filteredProblems.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => window.dopeyes.openPathInExplorer(`${workspaceDir}/${item.file}`)}
                    className="px-2.5 py-1.5 rounded-lg hover:bg-zinc-800/60 cursor-pointer flex items-start justify-between gap-3"
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      {item.severity === 'error' ? (
                        <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <span className="text-zinc-200">{item.message}</span>
                        {item.code && (
                          <span className="ml-2 text-zinc-500">[{item.code}]</span>
                        )}
                      </div>
                    </div>
                    <span className="text-[11px] text-indigo-300 shrink-0">
                      {item.file}:{item.line}:{item.col}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* 2. OUTPUT */}
        {activeTab === 'output' && (
          <div className="h-full flex flex-col bg-[#080a0f]">
            <div className="px-3 py-1.5 border-b border-zinc-800/70 flex flex-wrap items-center justify-between gap-2 bg-[#0c0f15] shrink-0">
              <div className="flex items-center gap-1.5 text-[10.5px] text-zinc-400">
                <span>Persistent Logs:</span>
                <span className="font-mono text-zinc-500">logs/errors-warnings.log</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={async () => {
                    const rep = await window.dopeyes.exportErrorReport();
                    await navigator.clipboard.writeText(rep.content);
                    onNotify('Error & warning report copied to clipboard.', 'success');
                  }}
                  className="px-2 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-200 text-[10.5px] flex items-center gap-1"
                >
                  <AlertTriangle className="w-3 h-3" />
                  Copy Error Report
                </button>
                <button
                  type="button"
                  onClick={() => void window.dopeyes.openLogsFolder()}
                  className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[10.5px] flex items-center gap-1"
                >
                  <FolderOpen className="w-3 h-3" />
                  Logs Folder
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-3 font-mono text-[11.5px] space-y-1">
              {filteredOutput.length === 0 ? (
                <div className="text-zinc-500 text-xs font-sans">Sin registros en este canal.</div>
              ) : (
                filteredOutput.map((line) => (
                  <div key={line.id} className="flex items-start gap-2 leading-snug">
                    <span className="text-zinc-600 shrink-0">
                      {new Date(line.timestamp).toLocaleTimeString()}
                    </span>
                    <span className="px-1.5 rounded bg-zinc-900 border border-zinc-800 text-[10px] text-indigo-300 shrink-0">
                      {line.channel}
                    </span>
                    <span
                      className={
                        line.level === 'error'
                          ? 'text-rose-400'
                          : line.level === 'warn'
                            ? 'text-amber-300'
                            : line.level === 'success'
                              ? 'text-emerald-300'
                              : 'text-zinc-300'
                      }
                    >
                      {line.message}
                    </span>
                  </div>
                ))
              )}
              <div ref={outputEndRef} />
            </div>
          </div>
        )}

        {/* 3. DEBUG CONSOLE */}
        {activeTab === 'debug' && (
          <div className="h-full flex flex-col bg-[#080a0f]">
            <div className="px-3 py-1.5 border-b border-zinc-800/70 flex flex-wrap items-center gap-1 shrink-0">
              <span className="text-[10px] text-zinc-500 uppercase mr-1">Inspección rápida:</span>
              {QUICK_DEBUG_COMMANDS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => void handleRunDebug(c)}
                  className="text-[10.5px] font-mono px-2 py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-cyan-300"
                >
                  {c}
                </button>
              ))}
            </div>
            <div className="flex-1 overflow-y-auto p-3 font-mono text-[11.5px] space-y-2.5">
              {debugHistory.map((item) => (
                <div key={item.id} className="space-y-1">
                  <div className="text-cyan-400">&gt; {item.command}</div>
                  <pre
                    className={`whitespace-pre-wrap pl-3 border-l-2 ${
                      item.ok ? 'border-zinc-700 text-zinc-300' : 'border-rose-500 text-rose-300'
                    }`}
                  >
                    {item.output}
                  </pre>
                </div>
              ))}
              <div ref={debugEndRef} />
            </div>
            <div className="px-3 py-1.5 border-t border-zinc-800 flex items-center gap-2 bg-[#0d1017] shrink-0">
              <span className="text-cyan-400 font-mono text-xs">&gt;</span>
              <input
                type="text"
                value={debugInput}
                onChange={(e) => setDebugInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleRunDebug();
                }}
                placeholder='Escribe comando debug (help, status, memory, brain, ports, gc, clear)...'
                className="flex-1 bg-transparent font-mono text-xs text-zinc-100 placeholder:text-zinc-600 outline-none"
              />
            </div>
          </div>
        )}

        {/* 4. TERMINAL */}
        {activeTab === 'terminal' && (
          <div className="h-full grid grid-cols-12 bg-[#080a0f]">
            <div className="col-span-9 flex flex-col min-h-0 border-r border-zinc-800/80">
              <div className="px-3 py-1 border-b border-zinc-800/70 flex items-center gap-1.5 overflow-x-auto shrink-0 bg-[#0c0f15]">
                {QUICK_TERM_COMMANDS.map((cmd) => (
                  <button
                    key={cmd}
                    type="button"
                    onClick={() => void handleSendTermCommand(cmd)}
                    className="text-[10.5px] font-mono px-2 py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 shrink-0"
                  >
                    {cmd}
                  </button>
                ))}
                {activeTermId && (
                  <button
                    type="button"
                    onClick={() =>
                      setTermBuffers((prev) => ({ ...prev, [activeTermId]: '' }))
                    }
                    className="ml-auto text-[10.5px] text-zinc-500 hover:text-zinc-200 px-1.5"
                  >
                    Limpiar
                  </button>
                )}
              </div>

              <div className="flex-1 overflow-y-auto p-3 font-mono text-[11.5px] text-zinc-200 whitespace-pre-wrap leading-relaxed">
                {activeTermId ? termBuffers[activeTermId] || '' : 'Crea una sesión de terminal...'}
                <div ref={termEndRef} />
              </div>

              <div className="px-3 py-1.5 border-t border-zinc-800 flex items-center gap-2 bg-[#0d1017] shrink-0">
                <span className="text-emerald-400 font-mono text-xs">$</span>
                <input
                  type="text"
                  value={termInput}
                  onChange={(e) => setTermInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      void handleSendTermCommand();
                    } else if (e.key === 'ArrowUp' && termHistory.length > 0) {
                      e.preventDefault();
                      const nextIdx = Math.min(termHistory.length - 1, termHistIdx + 1);
                      setTermHistIdx(nextIdx);
                      setTermInput(termHistory[nextIdx]);
                    } else if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      const nextIdx = termHistIdx - 1;
                      if (nextIdx < 0) {
                        setTermHistIdx(-1);
                        setTermInput('');
                      } else {
                        setTermHistIdx(nextIdx);
                        setTermInput(termHistory[nextIdx]);
                      }
                    }
                  }}
                  placeholder="Ejecuta comandos en tu workspace (↑/↓ historial)..."
                  className="flex-1 bg-transparent font-mono text-xs text-zinc-100 placeholder:text-zinc-600 outline-none"
                />
              </div>
            </div>

            {/* Terminal Sessions List */}
            <div className="col-span-3 overflow-y-auto p-2 space-y-1 bg-[#0c0f15]">
              <div className="text-[10px] uppercase tracking-wider text-zinc-500 px-1.5 py-0.5">
                Sesiones ({terminals.length})
              </div>
              {terminals.map((t) => {
                const active = t.id === activeTermId;
                return (
                  <div
                    key={t.id}
                    onClick={() => setActiveTermId(t.id)}
                    className={`px-2 py-1.5 rounded-lg flex items-center justify-between gap-1.5 cursor-pointer text-xs ${
                      active
                        ? 'bg-indigo-500/20 text-white border border-indigo-500/40'
                        : 'text-zinc-400 hover:bg-zinc-800/50 border border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <TerminalIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span className="truncate text-[11.5px]">{t.title}</span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleKillTerminal(t.id);
                      }}
                      className="text-zinc-500 hover:text-rose-400 p-0.5"
                      title="Cerrar terminal"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 5. PORTS */}
        {activeTab === 'ports' && (
          <div className="h-full overflow-y-auto">
            {ports.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-xs text-zinc-500 gap-2">
                <p>No se detectaron puertos locales escuchando (o presiona Escanear puertos).</p>
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-zinc-950/90 text-[10.5px] uppercase text-zinc-500 sticky top-0">
                  <tr>
                    <th className="px-3 py-2">Puerto</th>
                    <th className="px-3 py-2">Proceso</th>
                    <th className="px-3 py-2">PID</th>
                    <th className="px-3 py-2">Dirección Local</th>
                    <th className="px-3 py-2 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60 font-mono">
                  {ports.map((p) => (
                    <tr key={`${p.port}-${p.pid}`} className="hover:bg-zinc-900/60">
                      <td className="px-3 py-1.5 text-emerald-300 font-bold">{p.port}</td>
                      <td className="px-3 py-1.5 text-zinc-200">{p.processName}</td>
                      <td className="px-3 py-1.5 text-zinc-400">{p.pid}</td>
                      <td className="px-3 py-1.5 text-indigo-300">{p.url}</td>
                      <td className="px-3 py-1.5">
                        <div className="flex items-center justify-end gap-1.5 font-sans">
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await window.dopeyes.startPortTunnel(p.port, 'cloudflared');
                              onNotify(res.message, res.ok ? 'success' : 'error');
                              if (res.ok) onSelectTab('terminal');
                            }}
                            className="px-2 py-0.5 rounded bg-cyan-500/15 hover:bg-cyan-500/30 border border-cyan-500/35 text-cyan-200 text-[11px] flex items-center gap-1"
                            title={`Start quick public tunnel for localhost:${p.port} (cloudflared / localtunnel)`}
                          >
                            <Network className="w-3 h-3" />
                            Tunnel
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenPortInWebView(p.url, `localhost:${p.port}`)}
                            className="px-2 py-0.5 rounded bg-indigo-500/20 hover:bg-indigo-500/35 border border-indigo-500/40 text-indigo-200 text-[11px] flex items-center gap-1"
                          >
                            <Globe className="w-3 h-3" />
                            WebView
                          </button>
                          <button
                            type="button"
                            onClick={() => window.dopeyes.openExternalUrl(p.url)}
                            className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[11px] flex items-center gap-1"
                          >
                            <ExternalLink className="w-3 h-3" />
                            Abrir
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await window.dopeyes.killPortProcess(p.pid);
                              onNotify(res.message, res.ok ? 'success' : 'error');
                              if (res.ok) await onRefreshPorts();
                            }}
                            className="px-2 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/30 border border-rose-500/30 text-rose-300 text-[11px] flex items-center gap-1"
                            title={`Detener ${p.processName} (PID ${p.pid})`}
                          >
                            <Square className="w-2.5 h-2.5" />
                            Stop
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
