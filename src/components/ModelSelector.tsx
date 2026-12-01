import React from 'react';
import type { ProviderConfig, ProviderId } from '@shared/types';
import { PROVIDERS_META } from '@shared/providers-meta';

interface ModelSelectorProps {
  provider: ProviderId;
  config?: ProviderConfig;
  value: string;
  onChange: (model: string) => void;
  compact?: boolean;
  className?: string;
}

export function ModelSelector({
  provider,
  config,
  value,
  onChange,
  compact = false,
  className = '',
}: ModelSelectorProps) {
  const meta = PROVIDERS_META[provider];
  const builtIn = meta.models;
  const custom = (config?.customModels ?? []).filter(
    (m) => !builtIn.some((b) => b.id === m)
  );
  const allOptions = [
    ...builtIn,
    ...custom.map((id) => ({ id, label: `${id} (Custom)` })),
  ];
  const current = value || config?.model || meta.defaultModel;
  if (!allOptions.some((o) => o.id === current)) {
    allOptions.unshift({ id: current, label: current });
  }

  return (
    <select
      value={current}
      onChange={(e) => onChange(e.target.value)}
      title={`Modelo de ${meta.name}`}
      className={`bg-zinc-950 border border-zinc-800 hover:border-zinc-700 focus:border-indigo-500 rounded-lg text-zinc-200 outline-none transition ${
        compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'
      } ${className}`}
    >
      {allOptions.map((opt) => (
        <option key={opt.id} value={opt.id} className="bg-zinc-950 text-zinc-100">
          {opt.label}
        </option>
      ))}
    </select>
  );
}
