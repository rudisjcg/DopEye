import React, { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { ProviderConfig, ProviderId } from '@shared/types';
import { PROVIDERS_META } from '@shared/providers-meta';

interface ModelSelectorProps {
  provider: ProviderId;
  config?: ProviderConfig;
  value: string;
  onChange: (model: string) => void;
  onSyncModels?: (provider: ProviderId) => Promise<void>;
  compact?: boolean;
  className?: string;
}

export function ModelSelector({
  provider,
  config,
  value,
  onChange,
  onSyncModels,
  compact = false,
  className = '',
}: ModelSelectorProps) {
  const [syncing, setSyncing] = useState(false);
  const meta = PROVIDERS_META[provider];
  const builtIn = meta.models;
  const custom = (config?.customModels ?? []).filter(
    (m) => !builtIn.some((b) => b.id === m)
  );
  // Put live/custom synced models first for local LLM or alongside built-ins
  const allOptions =
    provider === 'local'
      ? [
          ...custom.map((id) => ({ id, label: `${id} (Detected)` })),
          ...builtIn,
        ]
      : [
          ...builtIn,
          ...custom.map((id) => ({ id, label: `${id} (Live)` })),
        ];
  const current = value || config?.model || meta.defaultModel;
  if (!allOptions.some((o) => o.id === current)) {
    allOptions.unshift({ id: current, label: current });
  }

  const handleSync = async () => {
    if (!onSyncModels || syncing) return;
    setSyncing(true);
    try {
      await onSyncModels(provider);
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="inline-flex items-center gap-1">
      <select
        value={current}
        onChange={(e) => onChange(e.target.value)}
        title={`Model for ${meta.name}`}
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
      {onSyncModels && (
        <button
          type="button"
          onClick={() => void handleSync()}
          disabled={syncing}
          title={
            provider === 'local'
              ? 'Detect running Ollama / LM Studio models'
              : `Sync real-time models from ${meta.name} API`
          }
          className="p-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-sky-300 transition shrink-0"
        >
          <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin text-sky-400' : ''}`} />
        </button>
      )}
    </div>
  );
}
