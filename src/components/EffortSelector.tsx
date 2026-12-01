import React from 'react';
import { Flame } from 'lucide-react';
import type { EffortLevel } from '@shared/types';
import { EFFORT_OPTIONS } from '@shared/providers-meta';

interface EffortSelectorProps {
  value: EffortLevel;
  onChange: (effort: EffortLevel) => void;
  compact?: boolean;
}

const ACTIVE_CLASSES: Record<EffortLevel, string> = {
  low: 'bg-zinc-700 text-zinc-100 border-zinc-500',
  medium: 'bg-sky-500/25 text-sky-200 border-sky-400/50',
  high: 'bg-indigo-500/25 text-indigo-200 border-indigo-400/50',
  xhigh: 'bg-amber-500/25 text-amber-200 border-amber-400/50',
  max: 'bg-fuchsia-500/25 text-fuchsia-200 border-fuchsia-400/50',
};

export function EffortSelector({ value, onChange, compact = false }: EffortSelectorProps) {
  return (
    <div
      className={`inline-flex items-center rounded-lg bg-zinc-950 border border-zinc-800 p-0.5 ${
        compact ? 'gap-0.5' : 'gap-1'
      }`}
      title="Nivel de esfuerzo de razonamiento (Effort)"
    >
      <span className="px-1.5 text-[10px] text-zinc-500 flex items-center gap-0.5 select-none">
        <Flame className="w-3 h-3 text-amber-400" />
        {!compact && <span>Effort</span>}
      </span>
      {EFFORT_OPTIONS.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            title={`${opt.label}: ${opt.desc}`}
            className={`rounded-md border font-medium transition ${
              compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
            } ${
              active
                ? ACTIVE_CLASSES[opt.id]
                : 'border-transparent text-zinc-500 hover:text-zinc-200'
            }`}
          >
            {opt.short}
          </button>
        );
      })}
    </div>
  );
}
