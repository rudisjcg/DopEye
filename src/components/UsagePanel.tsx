import React, { useState } from 'react';
import { Clock, Calendar, RotateCcw, SlidersHorizontal, Gauge } from 'lucide-react';
import type { ProviderId, ProviderUsageSummary, UsageLimitsUpdate } from '@shared/types';
import { PLAN_QUOTA_PRESETS } from '@shared/providers-meta';

function formatCountdown(iso?: string): string {
  if (!iso) return 'Sin consumo';
  const diffMs = new Date(iso).getTime() - Date.now();
  if (diffMs <= 0) return 'Reiniciado';
  const mins = Math.floor(diffMs / 60000);
  const days = Math.floor(mins / (60 * 24));
  const hours = Math.floor((mins % (60 * 24)) / 60);
  const remMins = mins % 60;
  if (days > 0) return `reset en ${days}d ${hours}h`;
  if (hours > 0) return `reset en ${hours}h ${remMins}m`;
  return `reset en ${remMins}m`;
}

function barColor(leftPct: number): string {
  if (leftPct >= 50) return 'bg-emerald-400';
  if (leftPct >= 22) return 'bg-amber-400';
  return 'bg-rose-500';
}

function textColor(leftPct: number): string {
  if (leftPct >= 50) return 'text-emerald-300';
  if (leftPct >= 22) return 'text-amber-300';
  return 'text-rose-400';
}

export function UsageInlinePill({
  usage,
  compact = false,
}: {
  usage?: ProviderUsageSummary;
  compact?: boolean;
}) {
  if (!usage) return null;
  return (
    <div
      className={`inline-flex items-center gap-2 rounded-lg bg-zinc-950 border border-zinc-800 ${
        compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]'
      } font-mono`}
      title={`Plan: ${usage.planLabel}\n5h restante: ${usage.window5h.leftPercent}% (${usage.window5h.leftUnits}/${usage.window5h.limitUnits} ${usage.unitLabel})\nSemanal restante: ${usage.window7d.leftPercent}% (${usage.window7d.leftUnits}/${usage.window7d.limitUnits} ${usage.unitLabel})`}
    >
      <Gauge className="w-3 h-3 text-indigo-400 shrink-0" />
      <span className="flex items-center gap-1">
        <span className="text-zinc-500">5h:</span>
        <span className={`font-semibold ${textColor(usage.window5h.leftPercent)}`}>
          {usage.window5h.leftPercent}%
        </span>
      </span>
      <span className="text-zinc-700">|</span>
      <span className="flex items-center gap-1">
        <span className="text-zinc-500">7d:</span>
        <span className={`font-semibold ${textColor(usage.window7d.leftPercent)}`}>
          {usage.window7d.leftPercent}%
        </span>
      </span>
    </div>
  );
}

export function SidebarMiniUsage({ usage }: { usage?: ProviderUsageSummary }) {
  if (!usage) return null;
  return (
    <div className="mt-1 space-y-1">
      <div className="flex items-center gap-1.5">
        <span className="text-[9px] font-mono text-zinc-500 w-4">5h</span>
        <div className="flex-1 h-1 rounded-full bg-zinc-800 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${barColor(usage.window5h.leftPercent)}`}
            style={{ width: `${usage.window5h.leftPercent}%` }}
          />
        </div>
        <span className={`text-[9px] font-mono w-7 text-right ${textColor(usage.window5h.leftPercent)}`}>
          {usage.window5h.leftPercent}%
        </span>
      </div>
      <div className="flex items-center gap-1.5">
        <span className="text-[9px] font-mono text-zinc-500 w-4">7d</span>
        <div className="flex-1 h-1 rounded-full bg-zinc-800 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${barColor(usage.window7d.leftPercent)}`}
            style={{ width: `${usage.window7d.leftPercent}%` }}
          />
        </div>
        <span className={`text-[9px] font-mono w-7 text-right ${textColor(usage.window7d.leftPercent)}`}>
          {usage.window7d.leftPercent}%
        </span>
      </div>
    </div>
  );
}

interface UsageCardDetailedProps {
  provider: ProviderId;
  usage?: ProviderUsageSummary;
  onUpdateLimits: (payload: UsageLimitsUpdate) => Promise<void>;
  onResetLedger: (provider: ProviderId) => Promise<void>;
}

export function UsageCardDetailed({
  provider,
  usage,
  onUpdateLimits,
  onResetLedger,
}: UsageCardDetailedProps) {
  const [calibrating, setCalibrating] = useState(false);
  const [cal5h, setCal5h] = useState<string>('');
  const [cal7d, setCal7d] = useState<string>('');

  if (!usage) return null;
  const presets = PLAN_QUOTA_PRESETS[provider];

  const handleCalibrate = async () => {
    const p5 = cal5h.trim() !== '' ? Number(cal5h) : undefined;
    const p7 = cal7d.trim() !== '' ? Number(cal7d) : undefined;
    await onUpdateLimits({
      provider,
      calibrate5hLeftPercent: Number.isFinite(p5) ? p5 : undefined,
      calibrate7dLeftPercent: Number.isFinite(p7) ? p7 : undefined,
    });
    setCal5h('');
    setCal7d('');
    setCalibrating(false);
  };

  return (
    <div className="rounded-xl border border-zinc-800/90 bg-zinc-950/75 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-200">
          <Gauge className="w-3.5 h-3.5 text-indigo-400" />
          <span>Usage Left (5h & Semanal)</span>
        </div>

        <div className="flex items-center gap-1.5">
          <select
            value={usage.planLabel}
            onChange={(e) => void onUpdateLimits({ provider, planLabel: e.target.value })}
            className="bg-zinc-900 border border-zinc-800 rounded px-1.5 py-0.5 text-[10.5px] text-zinc-300 outline-none"
            title="Plan de suscripción para calcular cuotas 5h y 7d"
          >
            {presets.map((p) => (
              <option key={p.label} value={p.label}>
                {p.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setCalibrating((v) => !v)}
            className="p-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white"
            title="Calibrar % restante manualmente (si ya usaste la cuenta fuera de DopEyes)"
          >
            <SlidersHorizontal className="w-3 h-3" />
          </button>

          <button
            type="button"
            onClick={() => void onResetLedger(provider)}
            className="p-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white"
            title="Reiniciar contador local de uso"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* 5-Hour Rolling Window Bar */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[10.5px]">
          <span className="flex items-center gap-1 text-zinc-400">
            <Clock className="w-3 h-3 text-cyan-400" />
            Ventana 5h
          </span>
          <div className="flex items-center gap-2 font-mono">
            <span className="text-zinc-500 text-[10px]">
              {formatCountdown(usage.window5h.resetAt)}
            </span>
            <span className={`font-bold ${textColor(usage.window5h.leftPercent)}`}>
              {usage.window5h.leftPercent}% libre
            </span>
          </div>
        </div>
        <div className="h-2 rounded-full bg-zinc-900 overflow-hidden border border-zinc-800/80">
          <div
            className={`h-full rounded-full transition-all duration-300 ${barColor(usage.window5h.leftPercent)}`}
            style={{ width: `${usage.window5h.leftPercent}%` }}
          />
        </div>
        <div className="flex justify-between text-[10px] font-mono text-zinc-500">
          <span>
            Usado: {usage.window5h.usedUnits} / {usage.window5h.limitUnits} {usage.unitLabel} ({usage.window5h.runs} runs)
          </span>
          {usage.window5h.tokens > 0 && (
            <span>{usage.window5h.tokens.toLocaleString()} tok</span>
          )}
        </div>
      </div>

      {/* Weekly 7-Day Window Bar */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[10.5px]">
          <span className="flex items-center gap-1 text-zinc-400">
            <Calendar className="w-3 h-3 text-indigo-400" />
            Semanal (7d)
          </span>
          <div className="flex items-center gap-2 font-mono">
            <span className="text-zinc-500 text-[10px]">
              {formatCountdown(usage.window7d.resetAt)}
            </span>
            <span className={`font-bold ${textColor(usage.window7d.leftPercent)}`}>
              {usage.window7d.leftPercent}% libre
            </span>
          </div>
        </div>
        <div className="h-2 rounded-full bg-zinc-900 overflow-hidden border border-zinc-800/80">
          <div
            className={`h-full rounded-full transition-all duration-300 ${barColor(usage.window7d.leftPercent)}`}
            style={{ width: `${usage.window7d.leftPercent}%` }}
          />
        </div>
        <div className="flex justify-between text-[10px] font-mono text-zinc-500">
          <span>
            Usado: {usage.window7d.usedUnits} / {usage.window7d.limitUnits} {usage.unitLabel} ({usage.window7d.runs} runs)
          </span>
          {usage.window7d.tokens > 0 && (
            <span>{usage.window7d.tokens.toLocaleString()} tok</span>
          )}
        </div>
      </div>

      {/* Live API Remaining (Tripo credits / ElevenLabs chars) */}
      {usage.liveApiRemaining && (
        <div className="text-[10.5px] px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 font-mono">
          API en vivo: {usage.liveApiRemaining}
          {typeof usage.liveApiPercent === 'number' ? ` (${usage.liveApiPercent}%)` : ''}
        </div>
      )}

      {/* Manual Calibration Popover */}
      {calibrating && (
        <div className="p-2.5 rounded-lg bg-zinc-900 border border-indigo-500/30 space-y-2">
          <div className="text-[10.5px] text-indigo-200 font-medium">
            Calibrar % restante real (sync con uso fuera de DopEyes)
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              min={0}
              max={100}
              value={cal5h}
              onChange={(e) => setCal5h(e.target.value)}
              placeholder={`5h % libre (actual ${usage.window5h.leftPercent}%)`}
              className="bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-[11px] text-zinc-100 outline-none"
            />
            <input
              type="number"
              min={0}
              max={100}
              value={cal7d}
              onChange={(e) => setCal7d(e.target.value)}
              placeholder={`7d % libre (actual ${usage.window7d.leftPercent}%)`}
              className="bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-[11px] text-zinc-100 outline-none"
            />
          </div>
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setCalibrating(false)}
              className="px-2 py-1 rounded bg-zinc-800 text-[10.5px] text-zinc-300"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void handleCalibrate()}
              className="px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-[10.5px] text-white font-medium"
            >
              Aplicar
            </button>
          </div>
        </div>
      )}

      {/* Per-Model Breakdown */}
      {usage.models.length > 0 && (
        <div className="pt-1.5 border-t border-zinc-800/80 space-y-1">
          <div className="text-[10px] uppercase tracking-wider text-zinc-500">
            Consumo por modelo
          </div>
          <div className="space-y-1 max-h-24 overflow-y-auto">
            {usage.models.map((m) => (
              <div
                key={m.model}
                className="flex items-center justify-between text-[10.5px] font-mono bg-zinc-900/70 px-2 py-1 rounded"
              >
                <span className="text-zinc-200 truncate max-w-[160px]">{m.model}</span>
                <span className="text-zinc-400 shrink-0">
                  5h: <strong className="text-cyan-300">{m.runs5h}</strong> · 7d:{' '}
                  <strong className="text-indigo-300">{m.runs7d}</strong>
                  {m.tokens7d > 0 ? ` (${(m.tokens7d / 1000).toFixed(1)}k tok)` : ''}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
