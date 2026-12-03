import type { AuthMode, EffortLevel, ProviderId, TaskType } from './types';

export const EFFORT_OPTIONS: Array<{
  id: EffortLevel;
  label: string;
  short: string;
  desc: string;
}> = [
  { id: 'low', label: 'Low', short: 'Low', desc: 'Rápido y mínimo consumo de cuota' },
  { id: 'medium', label: 'Medium', short: 'Med', desc: 'Equilibrio velocidad y profundidad' },
  { id: 'high', label: 'High', short: 'High', desc: 'Razonamiento profundo' },
  { id: 'xhigh', label: 'XHigh', short: 'XHigh', desc: 'Análisis intensivo multi-paso' },
  { id: 'max', label: 'Max', short: 'Max', desc: 'Máximo presupuesto de pensamiento' },
];

export interface PlanQuotaPreset {
  label: string;
  unitLabel: string;
  limit5h: number;
  limit7d: number;
}

export const PLAN_QUOTA_PRESETS: Record<ProviderId, PlanQuotaPreset[]> = {
  claude: [
    { label: 'Claude Pro', unitLabel: 'msgs eq.', limit5h: 45, limit7d: 450 },
    { label: 'Claude Max 5x', unitLabel: 'msgs eq.', limit5h: 225, limit7d: 2250 },
    { label: 'Claude Max 20x', unitLabel: 'msgs eq.', limit5h: 900, limit7d: 9000 },
    { label: 'Anthropic API', unitLabel: 'k-tok', limit5h: 500, limit7d: 5000 },
  ],
  antigravity: [
    { label: 'Google AI Pro', unitLabel: 'msgs eq.', limit5h: 60, limit7d: 600 },
    { label: 'Google AI Ultra', unitLabel: 'msgs eq.', limit5h: 300, limit7d: 3000 },
    { label: 'Gemini API', unitLabel: 'k-tok', limit5h: 1000, limit7d: 10000 },
  ],
  codex: [
    { label: 'ChatGPT Plus', unitLabel: 'msgs eq.', limit5h: 50, limit7d: 500 },
    { label: 'ChatGPT Pro', unitLabel: 'msgs eq.', limit5h: 300, limit7d: 3000 },
    { label: 'OpenAI API', unitLabel: 'k-tok', limit5h: 600, limit7d: 6000 },
  ],
  local: [
    { label: 'Local Unlimited (Ollama / LM Studio)', unitLabel: 'msgs', limit5h: 9999, limit7d: 99999 },
  ],
  tripo: [
    { label: 'Tripo Basic', unitLabel: 'créditos', limit5h: 100, limit7d: 600 },
    { label: 'Tripo Pro', unitLabel: 'créditos', limit5h: 500, limit7d: 3000 },
    { label: 'Tripo Studio', unitLabel: 'créditos', limit5h: 1500, limit7d: 10000 },
  ],
  elevenlabs: [
    { label: 'Starter (30k)', unitLabel: 'k-chars', limit5h: 10, limit7d: 30 },
    { label: 'Creator (100k)', unitLabel: 'k-chars', limit5h: 30, limit7d: 100 },
    { label: 'Pro (500k)', unitLabel: 'k-chars', limit5h: 120, limit7d: 500 },
  ],
};

export interface ProviderMetadata {
  id: ProviderId;
  name: string;
  vendor: string;
  tagline: string;
  accentHex: string;
  badgeClass: string;
  supportsCli: boolean;
  supportsApi: boolean;
  defaultMode: AuthMode;
  defaultModel: string;
  models: { id: string; label: string }[];
  capabilities: TaskType[];
  canCoordinate: boolean;
  cliBinary?: string;
  cliInstallCmd?: string;
  cliInstallHint?: string;
  apiKeyUrl: string;
  apiKeyPlaceholder: string;
  webUrl: string;
}

export const PROVIDER_ORDER: ProviderId[] = [
  'claude',
  'antigravity',
  'codex',
  'local',
  'tripo',
  'elevenlabs',
];

export const PROVIDERS_META: Record<ProviderId, ProviderMetadata> = {
  claude: {
    id: 'claude',
    name: 'Claude',
    vendor: 'Anthropic',
    tagline: 'Arquitectura, código profundo, redacción y razonamiento',
    accentHex: '#f59e0b',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    supportsCli: true,
    supportsApi: true,
    defaultMode: 'cli',
    defaultModel: 'claude-sonnet-5-5',
    models: [
      { id: 'claude-fable-5-2', label: 'Claude Fable 5.2 (Top Tier · Agentes largos)' },
      { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 (Flagship · Código complejo)' },
      { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5 (Equilibrado · 1M ctx)' },
      { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 (Ultra rápido · Sub-agentes)' },
      { id: 'opus', label: 'Alias CLI: opus (Último Opus automático)' },
      { id: 'sonnet', label: 'Alias CLI: sonnet (Último Sonnet automático)' },
      { id: 'haiku', label: 'Alias CLI: haiku (Último Haiku automático)' },
    ],
    capabilities: ['chat', 'code', 'plan'],
    canCoordinate: true,
    cliBinary: 'claude',
    cliInstallCmd: 'npm install -g @anthropic-ai/claude-code',
    cliInstallHint: 'Usa tu suscripción Claude Pro/Max con `claude auth login`',
    apiKeyUrl: 'https://console.anthropic.com/settings/keys',
    apiKeyPlaceholder: 'sk-ant-api03-...',
    webUrl: 'https://claude.ai',
  },
  antigravity: {
    id: 'antigravity',
    name: 'Antigravity',
    vendor: 'Google',
    tagline: 'Agente autónomo Google, contexto 1M, Gemini 4 & 3.1 (Sync en vivo)',
    accentHex: '#38bdf8',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    supportsCli: true,
    supportsApi: true,
    defaultMode: 'api',
    defaultModel: 'gemini-4-carbon',
    models: [
      { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon (Fast · Reasoning Low/Med/High)' },
      { id: 'gemini-4-neon', label: 'Gemini 4 Neon (Flagship · Deep Reasoning)' },
      { id: 'gemini-3.1-pro-preview', label: 'Gemini 3.1 Pro Preview (1M ctx)' },
      { id: 'gemini-3.1-pro-preview-customtools', label: 'Gemini 3.1 Pro Tools (Agents & Bash)' },
      { id: 'gemini-3-flash-preview', label: 'Gemini 3 Flash Preview (Fast)' },
      { id: 'gemini-3.1-flash-lite-preview', label: 'Gemini 3.1 Flash Lite (Ultra fast)' },
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Stable)' },
    ],
    capabilities: ['chat', 'code', 'plan'],
    canCoordinate: true,
    cliBinary: 'agy',
    cliInstallHint: 'Conecta Antigravity CLI (`agy`) o usa tu Google/Gemini API Key',
    apiKeyUrl: 'https://aistudio.google.com/apikey',
    apiKeyPlaceholder: 'AIzaSy...',
    webUrl: 'https://aistudio.google.com',
  },
  codex: {
    id: 'codex',
    name: 'Codex',
    vendor: 'OpenAI',
    tagline: 'Ingeniería de software, refactors y ejecución de código',
    accentHex: '#10b981',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    supportsCli: true,
    supportsApi: true,
    defaultMode: 'cli',
    defaultModel: 'gpt-6.2-sol',
    models: [
      { id: 'gpt-6.2-astra', label: 'GPT-6.2 Astra (Flagship · Arquitectura y debugging)' },
      { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol (Workhorse · Ingeniería a escala)' },
      { id: 'gpt-6.1-sol', label: 'GPT-6.1 Sol (Estable · Agentes)' },
      { id: 'gpt-6.1-terra', label: 'GPT-6.1 Terra (Rápido · Scripts y uso preciso)' },
      { id: 'o3', label: 'o3 (Razonamiento clásico)' },
      { id: 'o4-mini', label: 'o4-mini (Razonamiento ligero)' },
    ],
    capabilities: ['chat', 'code', 'plan'],
    canCoordinate: true,
    cliBinary: 'codex',
    cliInstallCmd: 'npm install -g @openai/codex',
    cliInstallHint: 'Usa tu suscripción ChatGPT Plus/Pro con `codex login`',
    apiKeyUrl: 'https://platform.openai.com/api-keys',
    apiKeyPlaceholder: 'sk-proj-...',
    webUrl: 'https://chatgpt.com',
  },
  local: {
    id: 'local',
    name: 'Local LLM',
    vendor: 'Ollama / LM Studio',
    tagline: 'Modelos locales gratuitos en tu GPU/CPU (Qwen, Llama, DeepSeek) · $0 tokens',
    accentHex: '#22d3ee',
    badgeClass: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
    supportsCli: false,
    supportsApi: true,
    defaultMode: 'api',
    defaultModel: 'qwen2.5-coder:latest',
    models: [
      { id: 'qwen2.5-coder:latest', label: 'Qwen 2.5 Coder (Local · Ollama)' },
      { id: 'qwen3:8b', label: 'Qwen 3 8B (Local · Thinking)' },
      { id: 'deepseek-r1:8b', label: 'DeepSeek R1 8B (Local · Reasoning)' },
      { id: 'llama3.2:latest', label: 'Llama 3.2 (Local · Fast)' },
    ],
    capabilities: ['chat', 'code', 'plan'],
    canCoordinate: true,
    apiKeyUrl: 'https://ollama.com/download',
    apiKeyPlaceholder: 'http://127.0.0.1:11434 (No API key needed)',
    webUrl: 'https://ollama.com/library',
  },
  tripo: {
    id: 'tripo',
    name: 'Tripo3D',
    vendor: 'Tripo AI',
    tagline: 'Generación de modelos 3D (.glb) desde texto o imagen',
    accentHex: '#a855f7',
    badgeClass: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
    supportsCli: false,
    supportsApi: true,
    defaultMode: 'api',
    defaultModel: 'v3.1-20260211',
    models: [
      { id: 'v3.1-20260211', label: 'Tripo v3.1 (Última generación · PBR Ultra)' },
      { id: 'v3.0', label: 'Tripo v3.0 (Geometría avanzada)' },
      { id: 'v2.5-20250123', label: 'Tripo v2.5 (Estándar PBR)' },
    ],
    capabilities: ['text_to_3d', 'image_to_3d'],
    canCoordinate: false,
    apiKeyUrl: 'https://platform.tripo3d.ai/api-keys',
    apiKeyPlaceholder: 'tsk_...',
    webUrl: 'https://studio.tripo3d.ai',
  },
  elevenlabs: {
    id: 'elevenlabs',
    name: 'ElevenLabs',
    vendor: 'ElevenLabs',
    tagline: 'Síntesis de voz realista (TTS) y efectos de sonido (SFX)',
    accentHex: '#f43f5e',
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    supportsCli: false,
    supportsApi: true,
    defaultMode: 'api',
    defaultModel: 'eleven_v3',
    models: [
      { id: 'eleven_v4', label: 'Eleven v4 (Última generación · Expresión total)' },
      { id: 'eleven_v3', label: 'Eleven v3 (Expresivo · Tags [whispers]/[laughs])' },
      { id: 'eleven_flash_v2_5', label: 'Flash v2.5 (Ultra baja latencia)' },
      { id: 'eleven_multilingual_v2', label: 'Multilingual v2 (Clásico estable)' },
    ],
    capabilities: ['tts', 'sfx'],
    canCoordinate: false,
    apiKeyUrl: 'https://elevenlabs.io/app/settings/api-keys',
    apiKeyPlaceholder: 'sk_...',
    webUrl: 'https://elevenlabs.io/app',
  },
};
