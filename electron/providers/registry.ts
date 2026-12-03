import type { ProviderId } from '@shared/types';
import type { ProviderAdapter } from './base';
import { claudeAdapter } from './claude';
import { antigravityAdapter } from './antigravity';
import { codexAdapter } from './codex';
import { localAdapter } from './local';
import { tripoAdapter } from './tripo';
import { elevenLabsAdapter } from './elevenlabs';

export const PROVIDER_REGISTRY: Record<ProviderId, ProviderAdapter> = {
  claude: claudeAdapter,
  antigravity: antigravityAdapter,
  codex: codexAdapter,
  local: localAdapter,
  tripo: tripoAdapter,
  elevenlabs: elevenLabsAdapter,
};
