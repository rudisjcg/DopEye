import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Brain, FileCode2, GitFork, Loader2, Maximize2, Pin, X } from 'lucide-react';
import type { BrainLookupEvent } from '@shared/types';
import { ProviderBadge } from './ProviderBadge';

interface BrainLookupPopupProps {
  event: BrainLookupEvent | null;
  onDismiss: () => void;
  onOpenBrain: () => void;
}

export function BrainLookupPopup({ event, onDismiss, onOpenBrain }: BrainLookupPopupProps) {
  const [pinned, setPinned] = useState(false);

  // Auto-hide gracefully 7.5 seconds after matched/done unless pinned
  useEffect(() => {
    if (!event || pinned || event.phase === 'scanning') return;
    const t = setTimeout(() => {
      onDismiss();
    }, 7500);
    return () => clearTimeout(t);
  }, [event, pinned, onDismiss]);

  return (
    <AnimatePresence>
      {event && (
        <motion.div
          key={event.id}
          initial={{ opacity: 0, y: 24, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 18, scale: 0.95 }}
          transition={{ duration: 0.2 }}
          className="fixed bottom-10 right-4 z-50 w-96 max-w-[92vw] rounded-2xl border border-emerald-400/45 bg-[#04100c]/95 backdrop-blur-xl shadow-2xl shadow-emerald-950/80 overflow-hidden"
        >
          {/* Top scanning shimmer beam */}
          <div className="h-1 bg-emerald-950 overflow-hidden">
            <div
              className={`h-full ${
                event.phase === 'scanning'
                  ? 'w-full animate-shimmer bg-emerald-400'
                  : 'w-full bg-gradient-to-r from-emerald-500 to-cyan-400'
              }`}
            />
          </div>

          {/* Header */}
          <div className="px-3.5 py-2.5 border-b border-emerald-500/20 flex items-center justify-between gap-2 bg-[#061711]">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center shrink-0">
                {event.phase === 'scanning' ? (
                  <Loader2 className="w-4 h-4 text-emerald-400 animate-spin" />
                ) : (
                  <Brain className="w-4 h-4 text-emerald-400 animate-pulse" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-[11.5px] font-bold text-emerald-100 truncate">
                  {event.phase === 'scanning'
                    ? 'IA buscando en el Cerebro...'
                    : `Extraídas ${event.matchedSymbols.length} funciones del Cerebro`}
                </div>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <ProviderBadge id={event.provider} size="xs" />
                  <span className="text-[9.5px] font-mono text-emerald-400/75 truncate">
                    {event.model}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setPinned((p) => !p)}
                className={`p-1 rounded transition ${
                  pinned
                    ? 'bg-emerald-500/25 text-emerald-200'
                    : 'text-emerald-400/60 hover:text-white'
                }`}
                title={pinned ? 'Desfijar mini-vista' : 'Fijar mini-vista'}
              >
                <Pin className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onOpenBrain}
                className="p-1 rounded text-emerald-400/70 hover:text-white"
                title="Abrir Cerebro Matrix completo"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onDismiss}
                className="p-1 rounded text-emerald-400/60 hover:text-rose-300"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Body: Mini live neural trace */}
          <div className="p-3 space-y-2.5 max-h-72 overflow-y-auto">
            <div className="text-[10.5px] font-mono text-emerald-300/80 bg-black/45 border border-emerald-500/15 rounded-lg px-2.5 py-1.5 truncate">
              Query: “{event.query}”
            </div>

            {/* Live extracted functions with source file & line */}
            {event.matchedSymbols.length > 0 ? (
              <div className="space-y-1">
                <div className="text-[9.5px] uppercase tracking-wider font-mono text-emerald-500/80">
                  Funciones sustraídas en tiempo real
                </div>
                {event.matchedSymbols.slice(0, 6).map((sym, idx) => (
                  <motion.div
                    key={`${sym.filePath}:${sym.name}:${sym.line}`}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: idx * 0.04 }}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-[11px] font-mono"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0 shadow-[0_0_6px_#34d399]" />
                      <span className="text-emerald-100 font-semibold truncate">{sym.name}()</span>
                    </div>
                    <span className="text-[10px] text-cyan-300/80 truncate max-w-[165px]">
                      {sym.filePath}:{sym.line}
                    </span>
                  </motion.div>
                ))}
              </div>
            ) : event.phase === 'scanning' ? (
              <div className="py-4 text-center text-[11px] font-mono text-emerald-400/75 animate-pulse">
                Recorriendo hilos de funciones y sinapsis...
              </div>
            ) : (
              <div className="text-[11px] text-zinc-400">
                Sin coincidencias directas (genera o regenera el Cerebro si cambiaste de proyecto).
              </div>
            )}

            {/* Source files */}
            {event.relevantFiles.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-1 border-t border-emerald-500/15">
                {event.relevantFiles.map((fp) => (
                  <span
                    key={fp}
                    className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded bg-black/50 border border-emerald-500/20 text-emerald-300/90"
                  >
                    <FileCode2 className="w-2.5 h-2.5" />
                    {fp.split('/').pop()}
                  </span>
                ))}
              </div>
            )}

            {/* Threads */}
            {event.threads.length > 0 && (
              <div className="pt-1 border-t border-emerald-500/15 space-y-1">
                <div className="text-[9.5px] uppercase font-mono text-cyan-400/80 flex items-center gap-1">
                  <GitFork className="w-3 h-3" />
                  Hilo de funciones
                </div>
                {event.threads.slice(0, 2).map((th, i) => (
                  <div key={i} className="text-[10px] font-mono text-zinc-300 truncate">
                    {th}
                  </div>
                ))}
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
