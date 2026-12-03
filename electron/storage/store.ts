import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AgentActivityEntry,
  AppSettings,
  Artifact,
  AuthMode,
  EffortLevel,
  GenerativeUiItem,
  Mission,
  ProviderConfig,
  ProviderId,
} from '@shared/types';
import { PROVIDER_ORDER, PROVIDERS_META } from '@shared/providers-meta';
import {
  readEncryptedJson,
  writeEncryptedJson,
  type SecretVault,
} from '../security/vault';

interface PersistedProviderState {
  mode: AuthMode;
  model: string;
  effort?: EffortLevel;
  customModels?: string[];
  customCliPath?: string;
  extra?: Record<string, string>;
}

interface StoreFile {
  providers: Partial<Record<ProviderId, PersistedProviderState>>;
  settings: AppSettings;
  missions: Mission[];
  artifacts: Artifact[];
  generativeUis: GenerativeUiItem[];
  activities: AgentActivityEntry[];
}

export class LocalStore {
  private storePath: string;
  private legacyStorePath: string;
  private artifactsDir: string;
  private data: StoreFile;

  constructor() {
    const userData = app.getPath('userData');
    fs.mkdirSync(userData, { recursive: true });
    this.storePath = path.join(userData, 'store.enc.json');
    this.legacyStorePath = path.join(userData, 'store.json');
    this.artifactsDir = path.join(userData, 'artifacts');
    fs.mkdirSync(this.artifactsDir, { recursive: true });
    this.data = this.load();
  }

  public getArtifactsDir(): string {
    return this.artifactsDir;
  }

  public ensureArtifactSubdir(sub: string): string {
    const dir = path.join(this.artifactsDir, sub);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  public toAssetUrl(filePath: string): string {
    return `dopeyes-asset://local?path=${encodeURIComponent(filePath)}`;
  }

  private defaultData(): StoreFile {
    const providers: Partial<Record<ProviderId, PersistedProviderState>> = {};
    for (const id of PROVIDER_ORDER) {
      const meta = PROVIDERS_META[id];
      providers[id] = {
        mode: meta.defaultMode,
        model: meta.defaultModel,
        customModels: [],
        extra: {},
      };
    }
    return {
      providers,
      settings: {
        workspaceDir: process.cwd(),
        recentWorkspaces: [process.cwd()],
        defaultCoordinator: 'claude',
        useBrainByDefault: true,
        uiLanguage: 'es',
        forceEnglishLlm: true,
        tokenSaverMode: true,
        fastWebSearchEnabled: true,
      },
      missions: [],
      artifacts: [],
      generativeUis: [],
      activities: [],
    };
  }

  private load(): StoreFile {
    const fallback = this.defaultData();
    try {
      const { data: parsed, migrated } = readEncryptedJson<Partial<StoreFile>>(
        this.storePath,
        this.legacyStorePath
      );
      if (!parsed) return fallback;
      const legacyDefaults: Record<ProviderId, string[]> = {
        claude: ['claude-sonnet-4-6'],
        antigravity: ['gemini-2.5-pro'],
        codex: ['gpt-4.1'],
        local: [],
        tripo: ['v2.5-20250123'],
        elevenlabs: ['eleven_multilingual_v2'],
      };
      const mergedProviders: Partial<Record<ProviderId, PersistedProviderState>> = {};
      for (const id of PROVIDER_ORDER) {
        const meta = PROVIDERS_META[id];
        const saved = parsed.providers?.[id];
        const savedModel = saved?.model;
        const upgradedModel =
          !savedModel || legacyDefaults[id].includes(savedModel) ? meta.defaultModel : savedModel;
        mergedProviders[id] = {
          mode: saved?.mode ?? meta.defaultMode,
          model: upgradedModel,
          effort: saved?.effort ?? 'medium',
          customModels: Array.isArray(saved?.customModels) ? saved.customModels : [],
          customCliPath: saved?.customCliPath,
          extra: saved?.extra ?? {},
        };
      }
      const loaded: StoreFile = {
        providers: mergedProviders,
        settings: {
          workspaceDir: parsed.settings?.workspaceDir || fallback.settings.workspaceDir,
          recentWorkspaces: Array.isArray(parsed.settings?.recentWorkspaces)
            ? parsed.settings.recentWorkspaces
            : [parsed.settings?.workspaceDir || fallback.settings.workspaceDir],
          defaultCoordinator: parsed.settings?.defaultCoordinator || 'claude',
          useBrainByDefault: parsed.settings?.useBrainByDefault ?? true,
          uiLanguage: parsed.settings?.uiLanguage === 'en' ? 'en' : 'es',
          forceEnglishLlm: parsed.settings?.forceEnglishLlm ?? true,
          tokenSaverMode: parsed.settings?.tokenSaverMode ?? true,
          fastWebSearchEnabled: parsed.settings?.fastWebSearchEnabled ?? true,
        },
        missions: Array.isArray(parsed.missions) ? parsed.missions : [],
        artifacts: Array.isArray(parsed.artifacts) ? parsed.artifacts : [],
        generativeUis: Array.isArray(parsed.generativeUis) ? parsed.generativeUis : [],
        activities: Array.isArray(parsed.activities) ? parsed.activities : [],
      };
      if (migrated) {
        writeEncryptedJson(this.storePath, loaded, this.legacyStorePath);
      }
      return loaded;
    } catch {
      return fallback;
    }
  }

  private save(): void {
    writeEncryptedJson(this.storePath, this.data, this.legacyStorePath);
  }

  public getProviderConfig(id: ProviderId, vault: SecretVault): ProviderConfig {
    const meta = PROVIDERS_META[id];
    const saved = this.data.providers[id];
    return {
      id,
      mode: saved?.mode ?? meta.defaultMode,
      model: saved?.model ?? meta.defaultModel,
      effort: saved?.effort ?? 'medium',
      customModels: saved?.customModels ?? [],
      hasApiKey: vault.hasApiKey(id),
      apiKeyPreview: vault.getMaskedPreview(id),
      customCliPath: saved?.customCliPath,
      extra: saved?.extra ?? {},
    };
  }

  public getAllProviderConfigs(vault: SecretVault): Record<ProviderId, ProviderConfig> {
    const result = {} as Record<ProviderId, ProviderConfig>;
    for (const id of PROVIDER_ORDER) {
      result[id] = this.getProviderConfig(id, vault);
    }
    return result;
  }

  public updateProviderConfig(
    id: ProviderId,
    updates: Partial<PersistedProviderState>
  ): void {
    const meta = PROVIDERS_META[id];
    const current = this.data.providers[id] ?? {
      mode: meta.defaultMode,
      model: meta.defaultModel,
      customModels: [],
      extra: {},
    };
    this.data.providers[id] = {
      ...current,
      ...updates,
      extra: updates.extra ? { ...(current.extra ?? {}), ...updates.extra } : current.extra,
    };
    this.save();
  }

  public getSettings(): AppSettings {
    return { ...this.data.settings };
  }

  public updateSettings(partial: Partial<AppSettings>): AppSettings {
    const next = { ...this.data.settings, ...partial };
    if (partial.workspaceDir) {
      const existing = this.data.settings.recentWorkspaces ?? [];
      next.recentWorkspaces = [
        partial.workspaceDir,
        ...existing.filter((p) => p !== partial.workspaceDir),
      ].slice(0, 8);
    }
    this.data.settings = next;
    this.save();
    return this.getSettings();
  }

  public getMissions(): Mission[] {
    return this.data.missions;
  }

  public getMission(id: string): Mission | undefined {
    return this.data.missions.find((m) => m.id === id);
  }

  public upsertMission(mission: Mission): Mission {
    const idx = this.data.missions.findIndex((m) => m.id === mission.id);
    const updated = { ...mission, updatedAt: new Date().toISOString() };
    if (idx >= 0) {
      this.data.missions[idx] = updated;
    } else {
      this.data.missions.unshift(updated);
    }
    if (this.data.missions.length > 100) {
      this.data.missions = this.data.missions.slice(0, 100);
    }
    this.save();
    return updated;
  }

  public deleteMission(missionId: string): void {
    this.data.missions = this.data.missions.filter((m) => m.id !== missionId);
    this.save();
  }

  public getArtifacts(): Artifact[] {
    return this.data.artifacts;
  }

  public addArtifact(artifact: Artifact): Artifact {
    this.data.artifacts.unshift(artifact);
    if (this.data.artifacts.length > 300) {
      this.data.artifacts = this.data.artifacts.slice(0, 300);
    }
    this.save();
    return artifact;
  }

  public getGenerativeUis(): GenerativeUiItem[] {
    return this.data.generativeUis;
  }

  public addGenerativeUi(item: GenerativeUiItem): GenerativeUiItem {
    this.data.generativeUis.unshift(item);
    if (this.data.generativeUis.length > 80) {
      this.data.generativeUis = this.data.generativeUis.slice(0, 80);
    }
    this.save();
    return item;
  }

  public deleteGenerativeUi(id: string): void {
    this.data.generativeUis = this.data.generativeUis.filter((g) => g.id !== id);
    this.save();
  }

  public getActivities(): AgentActivityEntry[] {
    return this.data.activities;
  }

  public upsertActivity(entry: AgentActivityEntry): void {
    const idx = this.data.activities.findIndex((a) => a.id === entry.id);
    if (idx >= 0) this.data.activities[idx] = entry;
    else this.data.activities.unshift(entry);
    if (this.data.activities.length > 150) {
      this.data.activities = this.data.activities.slice(0, 150);
    }
    this.save();
  }

  public clearActivities(): void {
    this.data.activities = this.data.activities.filter((a) => a.status === 'running');
    this.save();
  }
}
