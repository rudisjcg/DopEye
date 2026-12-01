import { app } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  EffortLevel,
  ModelUsageBreakdown,
  ProviderId,
  ProviderUsageSummary,
  UsageLimitsUpdate,
} from '@shared/types';
import { PLAN_QUOTA_PRESETS, PROVIDER_ORDER } from '@shared/providers-meta';
import { readEncryptedJson, writeEncryptedJson } from '../security/vault';

const FIVE_HOURS_MS = 5 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

interface UsageEventRecord {
  id: string;
  timestamp: string;
  provider: ProviderId;
  model: string;
  effort?: EffortLevel;
  tokens: number;
  units: number;
}

interface ProviderPlanConfig {
  planLabel: string;
  unitLabel: string;
  limit5h: number;
  limit7d: number;
  offset5hUnits?: number;
  offset5hExpiresAt?: string;
  offset7dUnits?: number;
  offset7dExpiresAt?: string;
  liveApiRemaining?: string;
  liveApiResetAt?: string;
  liveApiPercent?: number;
}

interface UsageLedgerFile {
  plans: Partial<Record<ProviderId, ProviderPlanConfig>>;
  events: UsageEventRecord[];
}

const EFFORT_UNIT_MULTIPLIER: Record<EffortLevel, number> = {
  low: 0.7,
  medium: 1.0,
  high: 1.6,
  xhigh: 2.4,
  max: 3.5,
};

export class UsageService {
  private filePath: string;
  private legacyFilePath: string;
  private data: UsageLedgerFile;

  constructor(private onUpdate: (summary: Record<ProviderId, ProviderUsageSummary>) => void) {
    const userData = app.getPath('userData');
    fs.mkdirSync(userData, { recursive: true });
    this.filePath = path.join(userData, 'usage-ledger.enc.json');
    this.legacyFilePath = path.join(userData, 'usage-ledger.json');
    this.data = this.load();
  }

  private defaultPlans(): Record<ProviderId, ProviderPlanConfig> {
    const out = {} as Record<ProviderId, ProviderPlanConfig>;
    for (const id of PROVIDER_ORDER) {
      const preset = PLAN_QUOTA_PRESETS[id][0];
      out[id] = {
        planLabel: preset.label,
        unitLabel: preset.unitLabel,
        limit5h: preset.limit5h,
        limit7d: preset.limit7d,
      };
    }
    return out;
  }

  private load(): UsageLedgerFile {
    const defaults = this.defaultPlans();
    try {
      const { data: parsed, migrated } = readEncryptedJson<Partial<UsageLedgerFile>>(
        this.filePath,
        this.legacyFilePath
      );
      if (!parsed) {
        return { plans: defaults, events: [] };
      }
      const mergedPlans: Partial<Record<ProviderId, ProviderPlanConfig>> = {};
      for (const id of PROVIDER_ORDER) {
        mergedPlans[id] = { ...defaults[id], ...(parsed.plans?.[id] ?? {}) };
      }
      const cutoff = Date.now() - 8 * 24 * 60 * 60 * 1000;
      const events = (parsed.events ?? []).filter(
        (e) => new Date(e.timestamp).getTime() >= cutoff
      );
      const loaded: UsageLedgerFile = { plans: mergedPlans, events };
      if (migrated) {
        writeEncryptedJson(this.filePath, loaded, this.legacyFilePath);
      }
      return loaded;
    } catch {
      return { plans: defaults, events: [] };
    }
  }

  private save(): void {
    const cutoff = Date.now() - 8 * 24 * 60 * 60 * 1000;
    this.data.events = this.data.events.filter(
      (e) => new Date(e.timestamp).getTime() >= cutoff
    );
    writeEncryptedJson(this.filePath, this.data, this.legacyFilePath);
  }

  public recordExecution(payload: {
    provider: ProviderId;
    model: string;
    effort?: EffortLevel;
    inputTokens?: number;
    outputTokens?: number;
    chars?: number;
    tripoCredits?: number;
  }): void {
    const plan = this.data.plans[payload.provider] ?? this.defaultPlans()[payload.provider];
    const totalTokens = (payload.inputTokens ?? 0) + (payload.outputTokens ?? 0);
    const effMult = payload.effort ? EFFORT_UNIT_MULTIPLIER[payload.effort] : 1;

    let units = effMult;
    if (payload.provider === 'tripo') {
      units = payload.tripoCredits ?? 25;
    } else if (payload.provider === 'elevenlabs') {
      units = Math.max(0.1, Number(((payload.chars ?? 200) / 1000).toFixed(2)));
    } else if (plan.unitLabel === 'k-tok') {
      units = Math.max(0.5, Number(((totalTokens || Math.round(effMult * 2000)) / 1000).toFixed(2)));
    } else {
      // Subscription message-equivalent units weighted by effort & heavy token runs
      const tokenFactor = totalTokens > 0 ? Math.max(0.6, totalTokens / 4000) : effMult;
      units = Number(Math.max(effMult, tokenFactor).toFixed(2));
    }

    this.data.events.push({
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      provider: payload.provider,
      model: payload.model,
      effort: payload.effort,
      tokens: totalTokens,
      units,
    });
    this.save();
    this.onUpdate(this.getSummary());
  }

  public recordLiveApiQuota(
    provider: ProviderId,
    info: { remainingLabel?: string; resetAt?: string; percentLeft?: number }
  ): void {
    const plan = this.data.plans[provider] ?? this.defaultPlans()[provider];
    if (info.remainingLabel !== undefined) plan.liveApiRemaining = info.remainingLabel;
    if (info.resetAt !== undefined) plan.liveApiResetAt = info.resetAt;
    if (info.percentLeft !== undefined) plan.liveApiPercent = Math.max(0, Math.min(100, Math.round(info.percentLeft)));
    this.data.plans[provider] = plan;
    this.save();
    this.onUpdate(this.getSummary());
  }

  public updateLimits(payload: UsageLimitsUpdate): Record<ProviderId, ProviderUsageSummary> {
    const plan = this.data.plans[payload.provider] ?? this.defaultPlans()[payload.provider];
    if (payload.planLabel) {
      plan.planLabel = payload.planLabel;
      const preset = PLAN_QUOTA_PRESETS[payload.provider].find((p) => p.label === payload.planLabel);
      if (preset && payload.limit5h === undefined && payload.limit7d === undefined) {
        plan.unitLabel = preset.unitLabel;
        plan.limit5h = preset.limit5h;
        plan.limit7d = preset.limit7d;
      }
    }
    if (typeof payload.limit5h === 'number' && payload.limit5h > 0) plan.limit5h = payload.limit5h;
    if (typeof payload.limit7d === 'number' && payload.limit7d > 0) plan.limit7d = payload.limit7d;

    const now = Date.now();
    // Compute current logged units so manual calibration sets an exact offset
    const currentEvents5h = this.data.events
      .filter((e) => e.provider === payload.provider && now - new Date(e.timestamp).getTime() <= FIVE_HOURS_MS)
      .reduce((acc, e) => acc + e.units, 0);
    const currentEvents7d = this.data.events
      .filter((e) => e.provider === payload.provider && now - new Date(e.timestamp).getTime() <= SEVEN_DAYS_MS)
      .reduce((acc, e) => acc + e.units, 0);

    if (typeof payload.calibrate5hLeftPercent === 'number') {
      const clamped = Math.max(0, Math.min(100, payload.calibrate5hLeftPercent));
      const desiredUsed = ((100 - clamped) / 100) * plan.limit5h;
      plan.offset5hUnits = Math.max(0, Number((desiredUsed - currentEvents5h).toFixed(2)));
      plan.offset5hExpiresAt = new Date(now + FIVE_HOURS_MS).toISOString();
    }

    if (typeof payload.calibrate7dLeftPercent === 'number') {
      const clamped = Math.max(0, Math.min(100, payload.calibrate7dLeftPercent));
      const desiredUsed = ((100 - clamped) / 100) * plan.limit7d;
      plan.offset7dUnits = Math.max(0, Number((desiredUsed - currentEvents7d).toFixed(2)));
      plan.offset7dExpiresAt = new Date(now + SEVEN_DAYS_MS).toISOString();
    }

    this.data.plans[payload.provider] = plan;
    this.save();
    const summary = this.getSummary();
    this.onUpdate(summary);
    return summary;
  }

  public resetLedger(provider?: ProviderId): Record<ProviderId, ProviderUsageSummary> {
    if (provider) {
      this.data.events = this.data.events.filter((e) => e.provider !== provider);
      const plan = this.data.plans[provider];
      if (plan) {
        plan.offset5hUnits = 0;
        plan.offset7dUnits = 0;
        plan.offset5hExpiresAt = undefined;
        plan.offset7dExpiresAt = undefined;
      }
    } else {
      this.data.events = [];
      for (const id of PROVIDER_ORDER) {
        const plan = this.data.plans[id];
        if (plan) {
          plan.offset5hUnits = 0;
          plan.offset7dUnits = 0;
          plan.offset5hExpiresAt = undefined;
          plan.offset7dExpiresAt = undefined;
        }
      }
    }
    this.save();
    const summary = this.getSummary();
    this.onUpdate(summary);
    return summary;
  }

  public getSummary(): Record<ProviderId, ProviderUsageSummary> {
    const now = Date.now();
    const result = {} as Record<ProviderId, ProviderUsageSummary>;
    const defaults = this.defaultPlans();

    for (const id of PROVIDER_ORDER) {
      const plan = this.data.plans[id] ?? defaults[id];
      const provEvents = this.data.events.filter((e) => e.provider === id);

      const ev5h = provEvents.filter((e) => now - new Date(e.timestamp).getTime() <= FIVE_HOURS_MS);
      const ev7d = provEvents.filter((e) => now - new Date(e.timestamp).getTime() <= SEVEN_DAYS_MS);

      const offset5hActive =
        plan.offset5hUnits &&
        plan.offset5hExpiresAt &&
        new Date(plan.offset5hExpiresAt).getTime() > now
          ? plan.offset5hUnits
          : 0;
      const offset7dActive =
        plan.offset7dUnits &&
        plan.offset7dExpiresAt &&
        new Date(plan.offset7dExpiresAt).getTime() > now
          ? plan.offset7dUnits
          : 0;

      const used5h = Number((ev5h.reduce((s, e) => s + e.units, 0) + offset5hActive).toFixed(1));
      const used7d = Number((ev7d.reduce((s, e) => s + e.units, 0) + offset7dActive).toFixed(1));
      const tokens5h = ev5h.reduce((s, e) => s + e.tokens, 0);
      const tokens7d = ev7d.reduce((s, e) => s + e.tokens, 0);

      const left5h = Math.max(0, Number((plan.limit5h - used5h).toFixed(1)));
      const left7d = Math.max(0, Number((plan.limit7d - used7d).toFixed(1)));

      const pct5h = plan.limit5h > 0 ? Math.max(0, Math.min(100, Math.round((left5h / plan.limit5h) * 100))) : 100;
      const pct7d = plan.limit7d > 0 ? Math.max(0, Math.min(100, Math.round((left7d / plan.limit7d) * 100))) : 100;

      const oldest5h = ev5h.length > 0 ? Math.min(...ev5h.map((e) => new Date(e.timestamp).getTime())) : null;
      const oldest7d = ev7d.length > 0 ? Math.min(...ev7d.map((e) => new Date(e.timestamp).getTime())) : null;

      const reset5h = oldest5h
        ? new Date(oldest5h + FIVE_HOURS_MS).toISOString()
        : offset5hActive > 0
          ? plan.offset5hExpiresAt
          : undefined;
      const reset7d = oldest7d
        ? new Date(oldest7d + SEVEN_DAYS_MS).toISOString()
        : offset7dActive > 0
          ? plan.offset7dExpiresAt
          : undefined;

      // Per-model breakdown
      const modelMap = new Map<string, ModelUsageBreakdown>();
      for (const e of ev7d) {
        const cur = modelMap.get(e.model) ?? {
          model: e.model,
          runs5h: 0,
          tokens5h: 0,
          units5h: 0,
          runs7d: 0,
          tokens7d: 0,
          units7d: 0,
          lastUsedAt: e.timestamp,
        };
        cur.runs7d += 1;
        cur.tokens7d += e.tokens;
        cur.units7d = Number((cur.units7d + e.units).toFixed(1));
        if (now - new Date(e.timestamp).getTime() <= FIVE_HOURS_MS) {
          cur.runs5h += 1;
          cur.tokens5h += e.tokens;
          cur.units5h = Number((cur.units5h + e.units).toFixed(1));
        }
        if (e.timestamp > cur.lastUsedAt) cur.lastUsedAt = e.timestamp;
        modelMap.set(e.model, cur);
      }

      result[id] = {
        provider: id,
        planLabel: plan.planLabel,
        unitLabel: plan.unitLabel,
        window5h: {
          usedUnits: used5h,
          limitUnits: plan.limit5h,
          leftUnits: left5h,
          leftPercent: pct5h,
          resetAt: reset5h,
          runs: ev5h.length,
          tokens: tokens5h,
        },
        window7d: {
          usedUnits: used7d,
          limitUnits: plan.limit7d,
          leftUnits: left7d,
          leftPercent: pct7d,
          resetAt: reset7d,
          runs: ev7d.length,
          tokens: tokens7d,
        },
        liveApiRemaining: plan.liveApiRemaining,
        liveApiResetAt: plan.liveApiResetAt,
        liveApiPercent: plan.liveApiPercent,
        models: Array.from(modelMap.values()).sort((a, b) => b.units7d - a.units7d),
        updatedAt: new Date().toISOString(),
      };
    }

    return result;
  }
}
