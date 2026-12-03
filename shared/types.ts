export type ProviderId = 'claude' | 'antigravity' | 'codex' | 'local' | 'tripo' | 'elevenlabs';

export type UiLanguage = 'es' | 'en';

export type AuthMode = 'cli' | 'api';

export type EffortLevel = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export type TaskType =
  | 'chat'
  | 'code'
  | 'plan'
  | 'text_to_3d'
  | 'image_to_3d'
  | 'tts'
  | 'sfx';

export type ModuleId =
  | 'mission'
  | 'studio'
  | 'codesampler'
  | 'genui'
  | 'brain'
  | 'tracker'
  | 'webview'
  | 'extensions'
  | 'vault'
  | 'connections';

export interface ProviderConfig {
  id: ProviderId;
  mode: AuthMode;
  model: string;
  effort?: EffortLevel;
  customModels?: string[];
  hasApiKey: boolean;
  apiKeyPreview?: string;
  customCliPath?: string;
  extra?: Record<string, string>;
}

export interface ProviderStatus {
  id: ProviderId;
  connected: boolean;
  mode: AuthMode;
  cliInstalled: boolean;
  cliVersion?: string;
  cliPath?: string;
  cliLoggedIn?: boolean;
  accountLabel?: string;
  quotaLabel?: string;
  error?: string;
  checkedAt: string;
}

export interface Artifact {
  id: string;
  type: 'text' | 'code' | 'model3d' | 'audio' | 'image' | 'ui';
  title: string;
  provider: ProviderId;
  missionId?: string;
  stepId?: string;
  filePath?: string;
  assetUrl?: string;
  previewUrl?: string;
  content?: string;
  mimeType?: string;
  createdAt: string;
  metadata?: Record<string, unknown>;
}

export interface ExecutionParams {
  model?: string;
  effort?: EffortLevel;
  voiceId?: string;
  voiceName?: string;
  durationSeconds?: number;
  imagePath?: string;
  modelVersion?: string;
  stability?: number;
  similarityBoost?: number;
}

export interface ExecutionRequest {
  runId?: string;
  provider: ProviderId;
  taskType: TaskType;
  prompt: string;
  systemPrompt?: string;
  workspaceDir?: string;
  params?: ExecutionParams;
  missionId?: string;
  stepId?: string;
  skillIds?: string[];
  useBrain?: boolean;
  useBlenderMcp?: boolean;
  mcpConfigPath?: string;
  blenderMcp?: {
    host: string;
    port: number;
    command: string;
    args: string[];
  };
  agentName?: string;
  agentRole?: string;
  parentRunId?: string;
  generativeUi?: boolean;
  useWebSearch?: boolean;
  messages?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

export interface ExecutionResult {
  runId: string;
  provider: ProviderId;
  model: string;
  effort?: EffortLevel;
  output: string;
  artifacts: Artifact[];
  generatedUi?: GenerativeUiItem;
  brainHits?: number;
  usageTokens?: { input: number; output: number; costUsd?: number };
}

export interface StreamEvent {
  runId: string;
  missionId?: string;
  stepId?: string;
  provider: ProviderId;
  kind: 'status' | 'log' | 'delta' | 'progress' | 'artifact' | 'brain' | 'tool' | 'done' | 'error';
  message?: string;
  delta?: string;
  progress?: number;
  artifact?: Artifact;
  error?: string;
  timestamp: string;
}

export type MissionStepStatus =
  | 'pending'
  | 'running'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'skipped';

export interface MissionStep {
  id: string;
  title: string;
  description: string;
  provider: ProviderId;
  model?: string;
  effort?: EffortLevel;
  taskType: TaskType;
  prompt: string;
  dependsOn: string[];
  skillIds?: string[];
  useBrain?: boolean;
  subAgentId?: string;
  params?: ExecutionParams;
  status: MissionStepStatus;
  progress?: number;
  output: string;
  logs: string[];
  artifacts: Artifact[];
  error?: string;
  startedAt?: string;
  finishedAt?: string;
}

export interface Mission {
  id: string;
  goal: string;
  coordinator: ProviderId;
  coordinatorModel?: string;
  coordinatorEffort?: EffortLevel;
  workspaceDir: string;
  skillIds?: string[];
  useBrain?: boolean;
  useWebSearch?: boolean;
  status:
    | 'draft'
    | 'planning'
    | 'awaiting_approval'
    | 'ready'
    | 'running'
    | 'completed'
    | 'failed'
    | 'cancelled';
  summary?: string;
  planMarkdown?: string;
  planFilePath?: string;
  approved?: boolean;
  approvedAt?: string;
  implementationSummary?: string;
  steps: MissionStep[];
  createdAt: string;
  updatedAt: string;
}

export interface ElevenLabsVoice {
  voice_id: string;
  name: string;
  category?: string;
  labels?: Record<string, string>;
  preview_url?: string;
}

// --- CodeSampler ---
export interface CodeChangeFile {
  path: string;
  status: 'added' | 'modified' | 'deleted' | 'renamed' | 'untracked';
  additions: number;
  deletions: number;
  diff: string;
  language: string;
}

export interface CodeSamplerSnapshot {
  workspaceDir: string;
  isGitRepo: boolean;
  branch?: string;
  hasBaseline: boolean;
  files: CodeChangeFile[];
  totalAdditions: number;
  totalDeletions: number;
  capturedAt: string;
}

// --- Project Brain ---
export interface BrainSymbol {
  id: string;
  name: string;
  kind: 'function' | 'component' | 'class' | 'hook' | 'method' | 'ipc' | 'route' | 'const';
  filePath: string;
  line: number;
  signature: string;
  exported: boolean;
  calls: string[];
}

export interface BrainFileNode {
  path: string;
  language: string;
  lines: number;
  sizeBytes: number;
  imports: string[];
  symbols: BrainSymbol[];
  summary: string;
}

export interface BrainThread {
  id: string;
  entrySymbol: string;
  entryKind: BrainSymbol['kind'];
  filePath: string;
  line: number;
  chain: Array<{ symbol: string; filePath: string; line: number }>;
}

export interface ProjectBrain {
  id: string;
  workspaceDir: string;
  projectName: string;
  generatedAt: string;
  stack: string[];
  totalFiles: number;
  totalLines: number;
  totalSymbols: number;
  files: BrainFileNode[];
  threads: BrainThread[];
  brainFilePath: string;
}

export interface BrainQueryResult {
  query: string;
  matchedSymbols: BrainSymbol[];
  relevantFiles: Array<{ path: string; reason: string; excerpt: string }>;
  threadSummary: string;
  contextText: string;
}

export interface BrainLookupEvent {
  id: string;
  runId: string;
  agentName: string;
  provider: ProviderId;
  model: string;
  query: string;
  phase: 'scanning' | 'matched' | 'done';
  matchedSymbols: Array<{
    name: string;
    kind: BrainSymbol['kind'];
    filePath: string;
    line: number;
  }>;
  relevantFiles: string[];
  threads: string[];
  timestamp: string;
}

// --- Unified Marketplace (Claude + ChatGPT/Codex + GitHub Top 5 Stars) ---
export type MarketplaceSource = 'claude' | 'chatgpt' | 'github';

export interface MarketplaceItem {
  id: string;
  name: string;
  fullName: string;
  description: string;
  source: MarketplaceSource;
  kind: 'skill' | 'plugin' | 'mcp';
  url: string;
  stars: number;
  license?: string;
  language?: string;
  updatedAt?: string;
  safetyLevel: 'safe' | 'review' | 'caution';
  safetyNotes: string[];
  installCommands: string[];
  skillInstruction?: string;
  readmeExcerpt?: string;
  tags: string[];
}

export interface MarketplaceInstallAction {
  id: string;
  type: 'dopeyes_skill' | 'dopeyes_plugin' | 'mcp_server' | 'cli_command' | 'blender_addon';
  title: string;
  target: string;
  detail: string;
  command?: string;
  enabledByDefault: boolean;
}

export interface MarketplaceLinkAnalysis {
  url: string;
  urlType: 'github_repo' | 'github_file' | 'npm_package' | 'pypi_package' | 'raw_file' | 'webpage';
  item: MarketplaceItem;
  detectedKind: 'mcp' | 'skill' | 'plugin' | 'blender_addon';
  summary: string;
  whatWillInstall: MarketplaceInstallAction[];
  detectedMcpConfig?: {
    serverName: string;
    command: string;
    args: string[];
    envKeys: string[];
  };
  requiredRuntimes: string[];
  requiredEnvVars: string[];
  filesDetected: string[];
  readmeExcerpt: string;
}

export interface MarketplaceSearchResult {
  query: string;
  source: MarketplaceSource | 'all';
  items: MarketplaceItem[];
  githubFallbackUsed: boolean;
  linkAnalysis?: MarketplaceLinkAnalysis;
}

// --- Blender MCP Live Tunnel ---
export interface BlenderMcpConfig {
  enabled: boolean;
  host: string;
  port: number;
  mcpCommand: string;
  mcpArgs: string[];
  autoExecuteBlocks: boolean;
}

export interface BlenderSceneObject {
  name: string;
  type?: string;
  location?: number[];
}

export interface BlenderSceneSummary {
  name?: string;
  objectCount: number;
  objects: BlenderSceneObject[];
  materialsCount?: number;
  activeObject?: string;
  raw?: string;
}

export interface BlenderMcpStatus extends BlenderMcpConfig {
  connected: boolean;
  uvxInstalled: boolean;
  mcpConfigPath: string;
  claudeSynced?: boolean;
  codexSynced?: boolean;
  scene?: BlenderSceneSummary;
  error?: string;
  checkedAt: string;
}

export interface BlenderExecResult {
  ok: boolean;
  output: string;
  error?: string;
  scene?: BlenderSceneSummary;
}

// --- Extensions: Skills, Plugins, Addons, Restrictions, SubAgents ---
export interface SkillItem {
  id: string;
  name: string;
  description: string;
  category: 'code' | 'ui' | 'architecture' | 'creative' | 'security' | 'custom';
  instruction: string;
  enabled: boolean;
  builtIn?: boolean;
}

export interface AddonPlugin {
  id: string;
  name: string;
  version: string;
  description: string;
  kind: 'plugin' | 'addon';
  enabled: boolean;
  builtIn?: boolean;
  promptHook?: string;
  capabilities: string[];
  manifestPath?: string;
}

export interface RestrictionRule {
  id: string;
  name: string;
  description: string;
  severity: 'hard' | 'warn';
  enabled: boolean;
  builtIn?: boolean;
  rulePrompt: string;
  readOnlyWorkspace?: boolean;
  blockShellCommands?: boolean;
  maxSteps?: number;
}

export interface SubAgentTemplate {
  id: string;
  name: string;
  role: string;
  provider: ProviderId;
  model: string;
  skillIds: string[];
  systemPrompt: string;
  useBrain: boolean;
  builtIn?: boolean;
}

export interface ExtensionsState {
  skills: SkillItem[];
  plugins: AddonPlugin[];
  restrictions: RestrictionRule[];
  subAgents: SubAgentTemplate[];
  pluginsDir: string;
}

// --- Live Agent Activity Tracking ---
export interface AgentActivityLog {
  time: string;
  kind: 'info' | 'tool' | 'brain' | 'error' | 'done';
  message: string;
}

export interface AgentActivityEntry {
  id: string;
  runId: string;
  agentName: string;
  role?: string;
  provider: ProviderId;
  model: string;
  parentRunId?: string;
  missionId?: string;
  stepId?: string;
  promptPreview: string;
  status: 'running' | 'completed' | 'failed' | 'cancelled';
  phase: string;
  startedAt: string;
  finishedAt?: string;
  progress?: number;
  charsGenerated: number;
  brainHits: number;
  logs: AgentActivityLog[];
}

// --- Generative UI ---
export interface GenerativeUiItem {
  id: string;
  title: string;
  provider: ProviderId;
  model: string;
  prompt: string;
  html: string;
  createdAt: string;
}

// --- VS Code-Style Bottom Workbench ---
export type BottomPanelTab = 'problems' | 'output' | 'debug' | 'terminal' | 'ports';

export interface TerminalSessionInfo {
  id: string;
  title: string;
  shell: 'powershell' | 'cmd';
  cwd: string;
  pid?: number;
  running: boolean;
  createdAt: string;
}

export interface TerminalDataEvent {
  sessionId: string;
  data: string;
  stream: 'stdout' | 'stderr' | 'system';
}

export interface TerminalExitEvent {
  sessionId: string;
  code: number | null;
}

export interface DiagnosticItem {
  id: string;
  severity: 'error' | 'warning' | 'info';
  file: string;
  line: number;
  col: number;
  code?: string;
  message: string;
  source: 'tsc' | 'eslint' | 'build' | 'json';
}

export interface ProblemsSnapshot {
  workspaceDir: string;
  items: DiagnosticItem[];
  errors: number;
  warnings: number;
  ranCommand: string;
  durationMs: number;
  scannedAt: string;
}

export type OutputChannel =
  | 'Main'
  | 'Orquestador'
  | 'Cerebro'
  | 'CLIs'
  | 'CodeSampler'
  | 'Terminal';

export interface OutputLogLine {
  id: string;
  channel: OutputChannel;
  level: 'info' | 'warn' | 'error' | 'success';
  message: string;
  timestamp: string;
}

export interface PortEntry {
  port: number;
  address: string;
  protocol: string;
  pid: number;
  processName: string;
  url: string;
}

export interface MemoryMetrics {
  totalMb: number;
  mainMb: number;
  rendererMb: number;
  gpuMb: number;
  otherMb: number;
  processCount: number;
  sampledAt: string;
}

export interface DebugEvalResult {
  ok: boolean;
  output: string;
  timestamp: string;
}

// --- Usage Left (5-Hour Rolling & Weekly 7-Day Quotas) ---
export interface UsageWindowStats {
  usedUnits: number;
  limitUnits: number;
  leftUnits: number;
  leftPercent: number;
  resetAt?: string;
  runs: number;
  tokens: number;
}

export interface ModelUsageBreakdown {
  model: string;
  runs5h: number;
  tokens5h: number;
  units5h: number;
  runs7d: number;
  tokens7d: number;
  units7d: number;
  lastUsedAt: string;
}

export interface ProviderUsageSummary {
  provider: ProviderId;
  planLabel: string;
  unitLabel: string;
  window5h: UsageWindowStats;
  window7d: UsageWindowStats;
  liveApiRemaining?: string;
  liveApiResetAt?: string;
  liveApiPercent?: number;
  models: ModelUsageBreakdown[];
  updatedAt: string;
}

export interface UsageLimitsUpdate {
  provider: ProviderId;
  planLabel?: string;
  limit5h?: number;
  limit7d?: number;
  calibrate5hLeftPercent?: number;
  calibrate7dLeftPercent?: number;
}

export interface AppSettings {
  workspaceDir: string;
  recentWorkspaces?: string[];
  defaultCoordinator: ProviderId;
  useBrainByDefault: boolean;
  uiLanguage: UiLanguage;
  forceEnglishLlm: boolean;
  tokenSaverMode: boolean;
  fastWebSearchEnabled: boolean;
}

export interface LogFilesInfo {
  logsDir: string;
  errorLogPath: string;
  fullLogPath: string;
  errorCount: number;
  warnCount: number;
  recentErrors: string[];
}

export interface WebSearchHit {
  title: string;
  url: string;
  snippet: string;
}

export interface WebSearchResult {
  query: string;
  hits: WebSearchHit[];
  compactContext: string;
  cached: boolean;
  durationMs: number;
}

export interface AppBootstrapData {
  configs: Record<ProviderId, ProviderConfig>;
  statuses: Record<ProviderId, ProviderStatus>;
  missions: Mission[];
  artifacts: Artifact[];
  settings: AppSettings;
  encryptionAvailable: boolean;
  artifactsDir: string;
  logsDir: string;
  brain: ProjectBrain | null;
  extensions: ExtensionsState;
  activities: AgentActivityEntry[];
  generativeUis: GenerativeUiItem[];
  usage: Record<ProviderId, ProviderUsageSummary>;
  blender: BlenderMcpStatus;
}

export interface DopEyesAPI {
  bootstrap: () => Promise<AppBootstrapData>;
  refreshStatuses: (providerId?: ProviderId) => Promise<Record<ProviderId, ProviderStatus>>;
  syncProviderModels: (id: ProviderId) => Promise<{
    models: string[];
    config: ProviderConfig;
    message: string;
  }>;
  updateProviderConfig: (payload: {
    id: ProviderId;
    mode?: AuthMode;
    model?: string;
    effort?: EffortLevel;
    customModels?: string[];
    apiKey?: string;
    clearApiKey?: boolean;
    customCliPath?: string;
    extra?: Record<string, string>;
  }) => Promise<{ config: ProviderConfig; status: ProviderStatus }>;
  startOAuthLogin: (id: ProviderId) => Promise<{ ok: boolean; message: string }>;
  logoutCli: (id: ProviderId) => Promise<{ ok: boolean; message: string }>;
  installCli: (id: ProviderId) => Promise<{ ok: boolean; message: string }>;
  executeDirect: (req: ExecutionRequest) => Promise<ExecutionResult>;
  delegateSubAgent: (payload: {
    subAgentId: string;
    prompt: string;
    workspaceDir?: string;
    extraSkillIds?: string[];
    useBrain?: boolean;
  }) => Promise<ExecutionResult>;
  cancelRun: (runId: string) => Promise<{ ok: boolean }>;
  planMission: (payload: {
    goal: string;
    coordinator: ProviderId;
    coordinatorModel?: string;
    coordinatorEffort?: EffortLevel;
    workspaceDir: string;
    enabledProviders?: ProviderId[];
    skillIds?: string[];
    useBrain?: boolean;
    useWebSearch?: boolean;
  }) => Promise<Mission>;
  saveMission: (mission: Mission) => Promise<Mission>;
  deleteMission: (missionId: string) => Promise<{ ok: boolean }>;
  approveAndExecuteMission: (missionId: string) => Promise<Mission>;
  executeMission: (missionId: string) => Promise<Mission>;
  executeMissionStep: (missionId: string, stepId: string) => Promise<Mission>;
  cancelMission: (missionId: string) => Promise<{ ok: boolean }>;
  getElevenLabsVoices: () => Promise<ElevenLabsVoice[]>;
  updateSettings: (partial: Partial<AppSettings>) => Promise<AppSettings>;
  pickFolder: () => Promise<string | null>;
  pickImageFile: () => Promise<string | null>;
  pickJsonFile: () => Promise<string | null>;
  openPathInExplorer: (filePath: string) => Promise<void>;
  openExternalUrl: (url: string) => Promise<void>;

  // CodeSampler
  getCodeChanges: (workspaceDir?: string) => Promise<CodeSamplerSnapshot>;
  captureCodeBaseline: (workspaceDir?: string) => Promise<CodeSamplerSnapshot>;
  revertCodeFile: (filePath: string, workspaceDir?: string) => Promise<{ ok: boolean; message: string }>;
  readWorkspaceFile: (filePath: string, workspaceDir?: string) => Promise<{ content: string; language: string }>;

  // Project Brain
  generateProjectBrain: (workspaceDir?: string) => Promise<ProjectBrain>;
  getProjectBrain: (workspaceDir?: string) => Promise<ProjectBrain | null>;
  queryProjectBrain: (query: string, workspaceDir?: string) => Promise<BrainQueryResult | null>;

  // Extensions (Skills, Plugins, Addons, Restrictions, SubAgents)
  getExtensions: () => Promise<ExtensionsState>;
  saveSkill: (skill: SkillItem) => Promise<ExtensionsState>;
  deleteSkill: (id: string) => Promise<ExtensionsState>;
  savePlugin: (plugin: AddonPlugin) => Promise<ExtensionsState>;
  deletePlugin: (id: string) => Promise<ExtensionsState>;
  importPluginFile: (filePath: string) => Promise<ExtensionsState>;
  saveRestriction: (rule: RestrictionRule) => Promise<ExtensionsState>;
  deleteRestriction: (id: string) => Promise<ExtensionsState>;
  saveSubAgent: (subAgent: SubAgentTemplate) => Promise<ExtensionsState>;
  deleteSubAgent: (id: string) => Promise<ExtensionsState>;

  // Generative UI & Activities
  deleteGenerativeUi: (id: string) => Promise<{ ok: boolean }>;
  clearActivities: () => Promise<{ ok: boolean }>;

  // VS Code Workbench: Terminal, Problems, Output, Debug, Ports, Memory
  createTerminal: (payload?: { shell?: 'powershell' | 'cmd'; cwd?: string }) => Promise<TerminalSessionInfo>;
  writeTerminal: (sessionId: string, input: string) => Promise<{ ok: boolean }>;
  killTerminal: (sessionId: string) => Promise<{ ok: boolean }>;
  listTerminals: () => Promise<TerminalSessionInfo[]>;
  scanProblems: (workspaceDir?: string) => Promise<ProblemsSnapshot>;
  getOutputLogs: () => Promise<OutputLogLine[]>;
  clearOutputLogs: () => Promise<{ ok: boolean }>;
  evalDebugCommand: (command: string) => Promise<DebugEvalResult>;
  listOpenPorts: () => Promise<PortEntry[]>;
  killPortProcess: (pid: number) => Promise<{ ok: boolean; message: string }>;
  getMemoryMetrics: () => Promise<MemoryMetrics>;
  optimizeMemory: () => Promise<{ metrics: MemoryMetrics; message: string }>;

  // Usage Left (5h + Weekly)
  getUsageSummary: () => Promise<Record<ProviderId, ProviderUsageSummary>>;
  updateUsageLimits: (payload: UsageLimitsUpdate) => Promise<Record<ProviderId, ProviderUsageSummary>>;
  resetUsageLedger: (provider?: ProviderId) => Promise<Record<ProviderId, ProviderUsageSummary>>;

  // Marketplace (Claude + ChatGPT/Codex + GitHub Top 5 Stars + Easy Install)
  searchMarketplace: (payload: {
    query: string;
    source: MarketplaceSource | 'all';
  }) => Promise<MarketplaceSearchResult>;
  inspectGithubRepoInstall: (fullName: string) => Promise<{
    installCommands: string[];
    skillInstruction: string;
    readmeExcerpt: string;
    safetyLevel: 'safe' | 'review' | 'caution';
    safetyNotes: string[];
  }>;
  easyInstallMarketplaceItem: (payload: {
    item: MarketplaceItem;
    runCliCommand?: string;
    workspaceDir?: string;
  }) => Promise<{ ok: boolean; message: string; extensions: ExtensionsState }>;
  analyzeMarketplaceUrl: (url: string) => Promise<MarketplaceLinkAnalysis>;
  installAnalyzedLink: (payload: {
    analysis: MarketplaceLinkAnalysis;
    selectedActionIds: string[];
    workspaceDir?: string;
  }) => Promise<{ ok: boolean; message: string; extensions: ExtensionsState; executedCommands: string[] }>;

  // Blender MCP Live Tunnel
  getBlenderStatus: () => Promise<BlenderMcpStatus>;
  updateBlenderConfig: (partial: Partial<BlenderMcpConfig>) => Promise<BlenderMcpStatus>;
  testBlenderConnection: () => Promise<BlenderMcpStatus>;
  syncBlenderMcpToClis: () => Promise<{
    ok: boolean;
    message: string;
    details: string[];
    status: BlenderMcpStatus;
  }>;
  executeBlenderPython: (code: string) => Promise<BlenderExecResult>;
  exportBlenderAddon: () => Promise<{ ok: boolean; filePath: string; message: string }>;

  // Fast Web Search, Tunnels, Local Models & Persistent Error/Warning Logs
  webSearch: (query: string) => Promise<WebSearchResult>;
  startPortTunnel: (port: number, provider?: 'cloudflared' | 'localtunnel') => Promise<{
    ok: boolean;
    sessionId?: string;
    message: string;
  }>;
  detectLocalModels: () => Promise<{
    running: boolean;
    backend?: 'ollama' | 'lmstudio' | 'openai-compat';
    baseUrl?: string;
    models: string[];
    loadedModels: string[];
    message: string;
  }>;
  getLogFilesInfo: () => Promise<LogFilesInfo>;
  openLogsFolder: () => Promise<void>;
  exportErrorReport: () => Promise<{ ok: boolean; filePath: string; content: string }>;
  reportRendererError: (payload: {
    level: 'error' | 'warn';
    source: string;
    message: string;
    stack?: string;
  }) => Promise<void>;

  // Live Events
  onStreamEvent: (cb: (event: StreamEvent) => void) => () => void;
  onMissionUpdate: (cb: (mission: Mission) => void) => () => void;
  onActivityUpdate: (cb: (activity: AgentActivityEntry) => void) => () => void;
  onGenerativeUiCreated: (cb: (item: GenerativeUiItem) => void) => () => void;
  onTerminalData: (cb: (event: TerminalDataEvent) => void) => () => void;
  onTerminalExit: (cb: (event: TerminalExitEvent) => void) => () => void;
  onOutputLog: (cb: (line: OutputLogLine) => void) => () => void;
  onUsageUpdate: (cb: (usage: Record<ProviderId, ProviderUsageSummary>) => void) => () => void;
  onBrainLookup: (cb: (event: BrainLookupEvent) => void) => () => void;
}
