import { contextBridge, ipcRenderer } from 'electron';
import type {
  AgentActivityEntry,
  BrainLookupEvent,
  DopEyesAPI,
  GenerativeUiItem,
  Mission,
  OutputLogLine,
  ProviderId,
  ProviderUsageSummary,
  StreamEvent,
  TerminalDataEvent,
  TerminalExitEvent,
} from '@shared/types';

const api: DopEyesAPI = {
  bootstrap: () => ipcRenderer.invoke('dopeyes:bootstrap'),
  refreshStatuses: (providerId) => ipcRenderer.invoke('dopeyes:refreshStatuses', providerId),
  syncProviderModels: (id) => ipcRenderer.invoke('dopeyes:syncProviderModels', id),
  updateProviderConfig: (payload) => ipcRenderer.invoke('dopeyes:updateProviderConfig', payload),
  startOAuthLogin: (id) => ipcRenderer.invoke('dopeyes:startOAuthLogin', id),
  logoutCli: (id) => ipcRenderer.invoke('dopeyes:logoutCli', id),
  installCli: (id) => ipcRenderer.invoke('dopeyes:installCli', id),
  executeDirect: (req) => ipcRenderer.invoke('dopeyes:executeDirect', req),
  delegateSubAgent: (payload) => ipcRenderer.invoke('dopeyes:delegateSubAgent', payload),
  cancelRun: (runId) => ipcRenderer.invoke('dopeyes:cancelRun', runId),
  planMission: (payload) => ipcRenderer.invoke('dopeyes:planMission', payload),
  saveMission: (mission) => ipcRenderer.invoke('dopeyes:saveMission', mission),
  deleteMission: (missionId) => ipcRenderer.invoke('dopeyes:deleteMission', missionId),
  approveAndExecuteMission: (missionId) =>
    ipcRenderer.invoke('dopeyes:approveAndExecuteMission', missionId),
  executeMission: (missionId) => ipcRenderer.invoke('dopeyes:executeMission', missionId),
  executeMissionStep: (missionId, stepId) =>
    ipcRenderer.invoke('dopeyes:executeMissionStep', missionId, stepId),
  cancelMission: (missionId) => ipcRenderer.invoke('dopeyes:cancelMission', missionId),
  getElevenLabsVoices: () => ipcRenderer.invoke('dopeyes:getElevenLabsVoices'),
  updateSettings: (partial) => ipcRenderer.invoke('dopeyes:updateSettings', partial),
  pickFolder: () => ipcRenderer.invoke('dopeyes:pickFolder'),
  pickImageFile: () => ipcRenderer.invoke('dopeyes:pickImageFile'),
  pickJsonFile: () => ipcRenderer.invoke('dopeyes:pickJsonFile'),
  openPathInExplorer: (filePath) => ipcRenderer.invoke('dopeyes:openPathInExplorer', filePath),
  openExternalUrl: (url) => ipcRenderer.invoke('dopeyes:openExternalUrl', url),

  // CodeSampler
  getCodeChanges: (workspaceDir) => ipcRenderer.invoke('dopeyes:getCodeChanges', workspaceDir),
  captureCodeBaseline: (workspaceDir) =>
    ipcRenderer.invoke('dopeyes:captureCodeBaseline', workspaceDir),
  revertCodeFile: (filePath, workspaceDir) =>
    ipcRenderer.invoke('dopeyes:revertCodeFile', filePath, workspaceDir),
  readWorkspaceFile: (filePath, workspaceDir) =>
    ipcRenderer.invoke('dopeyes:readWorkspaceFile', filePath, workspaceDir),

  // Project Brain
  generateProjectBrain: (workspaceDir) =>
    ipcRenderer.invoke('dopeyes:generateProjectBrain', workspaceDir),
  getProjectBrain: (workspaceDir) => ipcRenderer.invoke('dopeyes:getProjectBrain', workspaceDir),
  queryProjectBrain: (query, workspaceDir) =>
    ipcRenderer.invoke('dopeyes:queryProjectBrain', query, workspaceDir),

  // Extensions
  getExtensions: () => ipcRenderer.invoke('dopeyes:getExtensions'),
  saveSkill: (skill) => ipcRenderer.invoke('dopeyes:saveSkill', skill),
  deleteSkill: (id) => ipcRenderer.invoke('dopeyes:deleteSkill', id),
  savePlugin: (plugin) => ipcRenderer.invoke('dopeyes:savePlugin', plugin),
  deletePlugin: (id) => ipcRenderer.invoke('dopeyes:deletePlugin', id),
  importPluginFile: (filePath) => ipcRenderer.invoke('dopeyes:importPluginFile', filePath),
  saveRestriction: (rule) => ipcRenderer.invoke('dopeyes:saveRestriction', rule),
  deleteRestriction: (id) => ipcRenderer.invoke('dopeyes:deleteRestriction', id),
  saveSubAgent: (subAgent) => ipcRenderer.invoke('dopeyes:saveSubAgent', subAgent),
  deleteSubAgent: (id) => ipcRenderer.invoke('dopeyes:deleteSubAgent', id),

  // Generative UI & Activities
  deleteGenerativeUi: (id) => ipcRenderer.invoke('dopeyes:deleteGenerativeUi', id),
  clearActivities: () => ipcRenderer.invoke('dopeyes:clearActivities'),

  // VS Code Workbench
  createTerminal: (payload) => ipcRenderer.invoke('dopeyes:createTerminal', payload),
  writeTerminal: (sessionId, input) =>
    ipcRenderer.invoke('dopeyes:writeTerminal', sessionId, input),
  killTerminal: (sessionId) => ipcRenderer.invoke('dopeyes:killTerminal', sessionId),
  listTerminals: () => ipcRenderer.invoke('dopeyes:listTerminals'),
  scanProblems: (workspaceDir) => ipcRenderer.invoke('dopeyes:scanProblems', workspaceDir),
  getOutputLogs: () => ipcRenderer.invoke('dopeyes:getOutputLogs'),
  clearOutputLogs: () => ipcRenderer.invoke('dopeyes:clearOutputLogs'),
  evalDebugCommand: (command) => ipcRenderer.invoke('dopeyes:evalDebugCommand', command),
  listOpenPorts: () => ipcRenderer.invoke('dopeyes:listOpenPorts'),
  killPortProcess: (pid) => ipcRenderer.invoke('dopeyes:killPortProcess', pid),
  getMemoryMetrics: () => ipcRenderer.invoke('dopeyes:getMemoryMetrics'),
  optimizeMemory: () => ipcRenderer.invoke('dopeyes:optimizeMemory'),
  getUsageSummary: () => ipcRenderer.invoke('dopeyes:getUsageSummary'),
  updateUsageLimits: (payload) => ipcRenderer.invoke('dopeyes:updateUsageLimits', payload),
  resetUsageLedger: (provider) => ipcRenderer.invoke('dopeyes:resetUsageLedger', provider),
  searchMarketplace: (payload) => ipcRenderer.invoke('dopeyes:searchMarketplace', payload),
  inspectGithubRepoInstall: (fullName) =>
    ipcRenderer.invoke('dopeyes:inspectGithubRepoInstall', fullName),
  easyInstallMarketplaceItem: (payload) =>
    ipcRenderer.invoke('dopeyes:easyInstallMarketplaceItem', payload),
  analyzeMarketplaceUrl: (url) => ipcRenderer.invoke('dopeyes:analyzeMarketplaceUrl', url),
  installAnalyzedLink: (payload) => ipcRenderer.invoke('dopeyes:installAnalyzedLink', payload),

  // Blender MCP Live Tunnel
  getBlenderStatus: () => ipcRenderer.invoke('dopeyes:getBlenderStatus'),
  updateBlenderConfig: (partial) => ipcRenderer.invoke('dopeyes:updateBlenderConfig', partial),
  testBlenderConnection: () => ipcRenderer.invoke('dopeyes:testBlenderConnection'),
  syncBlenderMcpToClis: () => ipcRenderer.invoke('dopeyes:syncBlenderMcpToClis'),
  executeBlenderPython: (code) => ipcRenderer.invoke('dopeyes:executeBlenderPython', code),
  exportBlenderAddon: () => ipcRenderer.invoke('dopeyes:exportBlenderAddon'),

  // Fast Web Search, Quick Tunnels, Local Models & Persistent Logs
  webSearch: (query) => ipcRenderer.invoke('dopeyes:webSearch', query),
  startPortTunnel: (port, provider) =>
    ipcRenderer.invoke('dopeyes:startPortTunnel', port, provider),
  detectLocalModels: () => ipcRenderer.invoke('dopeyes:detectLocalModels'),
  getLogFilesInfo: () => ipcRenderer.invoke('dopeyes:getLogFilesInfo'),
  openLogsFolder: () => ipcRenderer.invoke('dopeyes:openLogsFolder'),
  exportErrorReport: () => ipcRenderer.invoke('dopeyes:exportErrorReport'),
  reportRendererError: (payload) => ipcRenderer.invoke('dopeyes:reportRendererError', payload),

  // Streams
  onStreamEvent: (cb: (event: StreamEvent) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, event: StreamEvent) => cb(event);
    ipcRenderer.on('dopeyes:stream', listener);
    return () => ipcRenderer.removeListener('dopeyes:stream', listener);
  },
  onMissionUpdate: (cb: (mission: Mission) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, mission: Mission) => cb(mission);
    ipcRenderer.on('dopeyes:missionUpdate', listener);
    return () => ipcRenderer.removeListener('dopeyes:missionUpdate', listener);
  },
  onActivityUpdate: (cb: (activity: AgentActivityEntry) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, activity: AgentActivityEntry) => cb(activity);
    ipcRenderer.on('dopeyes:activityUpdate', listener);
    return () => ipcRenderer.removeListener('dopeyes:activityUpdate', listener);
  },
  onGenerativeUiCreated: (cb: (item: GenerativeUiItem) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, item: GenerativeUiItem) => cb(item);
    ipcRenderer.on('dopeyes:generativeUiCreated', listener);
    return () => ipcRenderer.removeListener('dopeyes:generativeUiCreated', listener);
  },
  onTerminalData: (cb: (event: TerminalDataEvent) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, event: TerminalDataEvent) => cb(event);
    ipcRenderer.on('dopeyes:terminalData', listener);
    return () => ipcRenderer.removeListener('dopeyes:terminalData', listener);
  },
  onTerminalExit: (cb: (event: TerminalExitEvent) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, event: TerminalExitEvent) => cb(event);
    ipcRenderer.on('dopeyes:terminalExit', listener);
    return () => ipcRenderer.removeListener('dopeyes:terminalExit', listener);
  },
  onOutputLog: (cb: (line: OutputLogLine) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, line: OutputLogLine) => cb(line);
    ipcRenderer.on('dopeyes:outputLog', listener);
    return () => ipcRenderer.removeListener('dopeyes:outputLog', listener);
  },
  onUsageUpdate: (cb: (usage: Record<ProviderId, ProviderUsageSummary>) => void) => {
    const listener = (
      _e: Electron.IpcRendererEvent,
      usage: Record<ProviderId, ProviderUsageSummary>
    ) => cb(usage);
    ipcRenderer.on('dopeyes:usageUpdate', listener);
    return () => ipcRenderer.removeListener('dopeyes:usageUpdate', listener);
  },
  onBrainLookup: (cb: (event: BrainLookupEvent) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, event: BrainLookupEvent) => cb(event);
    ipcRenderer.on('dopeyes:brainLookup', listener);
    return () => ipcRenderer.removeListener('dopeyes:brainLookup', listener);
  },
};

contextBridge.exposeInMainWorld('dopeyes', api);
