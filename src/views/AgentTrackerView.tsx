import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Square,
  Trash2,
  Wrench,
  XCircle,
} from 'lucide-react';
import type { AgentActivityEntry } from '@shared/types';
import { ProviderBadge } from '../components/ProviderBadge';

interface AgentTrackerViewProps {
  activities: AgentActivityEntry[];
  onClearActivities: () => Promise<void>;
  onCancelRun: (runId: string) => Promise<void>;
}

function formatDuration(startIso: string, endIso?: string, nowMs?: number): string {
  const start = new Date(startIso).getTime();
  const end = endIso ? new Date(endIso).getTime() : (nowMs ?? Date.now());
  const sec = Math.max(0, Math.floor((end - start) / 1000));
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s}s`;
}

export function AgentTrackerView({
  activities,
  onClearActivities,
  onCancelRun,
}: AgentTrackerViewProps) {
  const [expandedId, setExpandedId] = useState<string | null>(activities[0]?.id ?? null);
  const [nowMs, setNowMs] = useState(Date.now());

  const runningCount = activities.filter((a) => a.status === 'running').length;

  useEffect(() => {
    if (runningCount === 0) return;
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, [runningCount]);

  return (
    <div className="h-full flex flex-col overflow-hidden bg-[#0b0e14]">
      {/* Header */}
      <div className="px-4 py-3 border-b border-zinc-800/80 bg-[#0e1118] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5">
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center border ${
              runningCount > 0
                ? 'bg-indigo-500/20 border-indigo-500/40 animate-pulse-ring'
                : 'bg-zinc-900 border-zinc-800'
            }`}
          >
            <Activity
              className={`w-4 h-4 ${runningCount > 0 ? 'text-indigo-400' : 'text-zinc-400'}`}
            />
          </div>
          <div>
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              Tracking de Agentes
              {runningCount > 0 && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/40">
                  {runningCount} en vivo
                </span>
              )}
            </h2>
            <p className="text-[11px] text-zinc-400">
              Telemetría en tiempo real: fases, consultas al Cerebro, tools y streaming.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void onClearActivities()}
          className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-[11px] text-zinc-300 flex items-center gap-1.5"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Limpiar historial
        </button>
      </div>

      {/* Feed */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
        {activities.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-8 text-zinc-500">
            <Activity className="w-8 h-8 text-zinc-700 mb-2" />
            <p className="text-xs font-medium text-zinc-300">Sin actividad registrada aún</p>
            <p className="text-[11px] mt-1 max-w-xs">
              Cada agente, sub-agente y paso de misión reportará aquí su estado en tiempo real.
            </p>
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {activities.map((act) => {
              const isExpanded = expandedId === act.id || act.status === 'running';
              return (
                <motion.div
                  key={act.id}
                  layout
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  className={`rounded-xl border bg-[#121620] overflow-hidden ${
                    act.status === 'running'
                      ? 'border-indigo-500/50 shadow-lg shadow-indigo-500/10'
                      : act.status === 'completed'
                        ? 'border-emerald-500/25'
                        : act.status === 'failed'
                          ? 'border-rose-500/35'
                          : 'border-zinc-800'
                  }`}
                >
                  <div
                    onClick={() => setExpandedId(expandedId === act.id ? null : act.id)}
                    className="p-3 cursor-pointer hover:bg-zinc-800/25 transition space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {act.status === 'running' ? (
                          <Loader2 className="w-4 h-4 text-indigo-400 animate-spin shrink-0" />
                        ) : act.status === 'completed' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : (
                          <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">{act.agentName}</div>
                          <div className="text-[10.5px] text-indigo-300/90 truncate">{act.phase}</div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[10px] font-mono text-zinc-400">
                          {formatDuration(act.startedAt, act.finishedAt, nowMs)}
                        </span>
                        {act.status === 'running' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onCancelRun(act.runId);
                            }}
                            className="p-1 rounded bg-rose-500/20 hover:bg-rose-500/40 text-rose-300"
                            title="Cancelar agente"
                          >
                            <Square className="w-3 h-3" />
                          </button>
                        )}
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5 text-zinc-500" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-zinc-500" />
                        )}
                      </div>
                    </div>

                    {/* Metadata badges */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <ProviderBadge id={act.provider} size="xs" />
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-400">
                        {act.model}
                      </span>
                      {act.brainHits > 0 && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-fuchsia-500/15 border border-fuchsia-500/30 text-fuchsia-300 flex items-center gap-1">
                          <Brain className="w-2.5 h-2.5" />
                          {act.brainHits} símbolos
                        </span>
                      )}
                      {act.charsGenerated > 0 && (
                        <span className="text-[10px] font-mono text-zinc-500">
                          {act.charsGenerated.toLocaleString()} chars
                        </span>
                      )}
                    </div>

                    {act.status === 'running' && (
                      <div className="h-1 rounded-full bg-zinc-900 overflow-hidden">
                        <div className="h-full w-full animate-shimmer bg-indigo-500/60" />
                      </div>
                    )}
                  </div>

                  {isExpanded && (
                    <div className="px-3 pb-3 pt-1.5 border-t border-zinc-800/70 space-y-2 bg-zinc-950/60">
                      <div className="text-[11px] text-zinc-400 italic truncate">
                        “{act.promptPreview}”
                      </div>
                      <div className="space-y-1 max-h-44 overflow-y-auto">
                        {act.logs.map((log, i) => (
                          <div
                            key={i}
                            className="flex items-start gap-2 text-[10.5px] font-mono leading-snug"
                          >
                            <span className="text-zinc-600 shrink-0">
                              {new Date(log.time).toLocaleTimeString()}
                            </span>
                            {log.kind === 'brain' ? (
                              <Brain className="w-3 h-3 text-fuchsia-400 shrink-0 mt-0.5" />
                            ) : log.kind === 'tool' ? (
                              <Wrench className="w-3 h-3 text-amber-400 shrink-0 mt-0.5" />
                            ) : null}
                            <span
                              className={
                                log.kind === 'error'
                                  ? 'text-rose-400'
                                  : log.kind === 'brain'
                                    ? 'text-fuchsia-300'
                                    : log.kind === 'tool'
                                      ? 'text-amber-300'
                                      : log.kind === 'done'
                                        ? 'text-emerald-300'
                                        : 'text-zinc-300'
                              }
                            >
                              {log.message}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </motion.div>
              );
            })}
          </AnimatePresence>
        )}
      </div>
    </div>
  );
}
