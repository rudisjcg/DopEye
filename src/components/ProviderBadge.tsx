import React from 'react';
import { Sparkles, Terminal, Box, AudioLines, Cpu, Server } from 'lucide-react';
import type { ProviderId } from '@shared/types';
import { PROVIDERS_META } from '@shared/providers-meta';

export function ProviderIcon({
  id,
  className = 'w-4 h-4',
}: {
  id: ProviderId;
  className?: string;
}) {
  switch (id) {
    case 'claude':
      return <Sparkles className={className} />;
    case 'antigravity':
      return <Cpu className={className} />;
    case 'codex':
      return <Terminal className={className} />;
    case 'local':
      return <Server className={className} />;
    case 'tripo':
      return <Box className={className} />;
    case 'elevenlabs':
      return <AudioLines className={className} />;
  }
}

export function ProviderBadge({
  id,
  connected,
  size = 'sm',
}: {
  id: ProviderId;
  connected?: boolean;
  size?: 'xs' | 'sm';
}) {
  const meta = PROVIDERS_META[id];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-medium ${meta.badgeClass} ${
        size === 'xs' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
      }`}
    >
      <ProviderIcon id={id} className={size === 'xs' ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
      <span>{meta.name}</span>
      {typeof connected === 'boolean' && (
        <span
          className={`w-1.5 h-1.5 rounded-full ${
            connected ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]' : 'bg-zinc-500'
          }`}
        />
      )}
    </span>
  );
}
