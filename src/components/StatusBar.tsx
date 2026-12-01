import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Brain,
  Cpu,
  Network,
  Sparkles,
  Terminal,
} from 'lucide-react';
import type { BottomPanelTab, MemoryMetrics, ProblemsSnapshot, ProjectBrain } from '@shared/types';

interface StatusBarProps {
  problems: ProblemsSnapshot | null;
  portsCount: number;
  memory: MemoryMetrics | null;
  brain: ProjectBrain | null;
  bottomOpen: boolean;
  onOpenBottomTab: (tab: BottomPanelTab) => void;
  onToggleBottom: () => void;
  onOptimizeMemory: () => Promise<void>;
}

export function StatusBar({
  problems,
  portsCount,
  memory,
  brain,
  bottomOpen,
  onOpenBottomTab,
  onToggleBottom,
  onOptimizeMemory,
}: StatusBarProps) {
  const errors = problems?.errors ?? 0;
  const warnings = problems?.warnings ?? 0;

  return (
    <footer className="h-6 px-2.5 bg-[#090b10] border-t border-zinc-800/90 flex items-center justify-between text-[10.5px] text-zinc-400 select-none shrink-0">
      {/* Left: Problems, Terminal, Ports */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => onOpenBottomTab('problems')}
          className="flex items-center gap-1.5 hover:text-white transition"
          title="Abrir panel Problems"
        >
          <span className={`flex items-center gap-0.5 ${errors > 0 ? 'text-rose-400' : ''}`}>
            <AlertCircle className="w-3 h-3" />
            {errors}
          </span>
          <span className={`flex items-center gap-0.5 ${warnings > 0 ? 'text-amber-400' : ''}`}>
            <AlertTriangle className="w-3 h-3" />
            {warnings}
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleBottom}
          className={`flex items-center gap-1 hover:text-white transition ${
            bottomOpen ? 'text-indigo-300' : ''
          }`}
          title="Alternar panel inferior estilo VS Code (Ctrl+`)"
        >
          <Terminal className="w-3 h-3" />
          <span>Workbench (Ctrl+`)</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenBottomTab('ports')}
          className="flex items-center gap-1 hover:text-white transition"
          title="Ver puertos locales activos"
        >
          <Network className="w-3 h-3 text-cyan-400" />
          <span>Puertos: {portsCount}</span>
        </button>
      </div>

      {/* Right: Brain + Live RAM Monitor & Optimizer */}
      <div className="flex items-center gap-3">
        {brain && (
          <span className="hidden sm:flex items-center gap-1 text-fuchsia-300/90">
            <Brain className="w-3 h-3" />
            {brain.totalSymbols} símbolos · {brain.threads.length} hilos
          </span>
        )}

        {memory && (
          <button
            type="button"
            onClick={() => void onOptimizeMemory()}
            className="flex items-center gap-1.5 hover:text-white transition"
            title={`Main: ${memory.mainMb} MB · UI: ${memory.rendererMb} MB · GPU: ${memory.gpuMb} MB · Otros: ${memory.otherMb} MB (${memory.processCount} procesos). Clic para liberar cachés RAM.`}
          >
            <Cpu
              className={`w-3 h-3 ${
                memory.totalMb > 420
                  ? 'text-amber-400'
                  : 'text-emerald-400'
              }`}
            />
            <span className="font-mono">
              RAM: {memory.totalMb} MB
            </span>
            <span className="text-[9.5px] px-1 rounded bg-zinc-800 text-zinc-300 hover:bg-indigo-600 hover:text-white flex items-center gap-0.5">
              <Sparkles className="w-2.5 h-2.5" />
              Optimizar
            </span>
          </button>
        )}
      </div>
    </footer>
  );
}
