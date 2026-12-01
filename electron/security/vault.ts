import { app, safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { ProviderId } from '@shared/types';

interface EncryptedEnvelope {
  format: 'dopeyes-dpapi-v1';
  encrypted: boolean;
  payload: string;
}

export function isOsEncryptionAvailable(): boolean {
  try {
    return safeStorage.isEncryptionAvailable();
  } catch {
    return false;
  }
}

export function writeEncryptedJson(encPath: string, data: unknown, legacyPlainPath?: string): boolean {
  fs.mkdirSync(path.dirname(encPath), { recursive: true });
  const jsonText = JSON.stringify(data, null, 2);
  const canEncrypt = isOsEncryptionAvailable();
  const envelope: EncryptedEnvelope = canEncrypt
    ? {
        format: 'dopeyes-dpapi-v1',
        encrypted: true,
        payload: safeStorage.encryptString(jsonText).toString('base64'),
      }
    : {
        format: 'dopeyes-dpapi-v1',
        encrypted: false,
        payload: Buffer.from(jsonText, 'utf-8').toString('base64'),
      };

  fs.writeFileSync(encPath, JSON.stringify(envelope, null, 2), {
    encoding: 'utf-8',
    mode: 0o600,
  });

  // Remove legacy plaintext file once safely migrated to DPAPI encrypted file
  if (legacyPlainPath && legacyPlainPath !== encPath && fs.existsSync(legacyPlainPath)) {
    try {
      fs.unlinkSync(legacyPlainPath);
    } catch {
      // ignore if locked
    }
  }
  return canEncrypt;
}

export function readEncryptedJson<T>(encPath: string, legacyPlainPath?: string): { data: T | null; migrated: boolean } {
  try {
    if (fs.existsSync(encPath)) {
      const raw = fs.readFileSync(encPath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<EncryptedEnvelope>;
      if (parsed.format === 'dopeyes-dpapi-v1' && typeof parsed.payload === 'string') {
        const text = parsed.encrypted
          ? safeStorage.decryptString(Buffer.from(parsed.payload, 'base64'))
          : Buffer.from(parsed.payload, 'base64').toString('utf-8');
        return { data: JSON.parse(text) as T, migrated: false };
      }
      // Fallback if file was plain JSON
      return { data: parsed as T, migrated: true };
    }

    if (legacyPlainPath && fs.existsSync(legacyPlainPath)) {
      const raw = fs.readFileSync(legacyPlainPath, 'utf-8');
      return { data: JSON.parse(raw) as T, migrated: true };
    }
  } catch {
    // fallback to null on corrupt file
  }
  return { data: null, migrated: false };
}

interface VaultFile {
  encrypted: boolean;
  secrets: Partial<Record<ProviderId, string>>;
}

export class SecretVault {
  private vaultPath: string;
  private cache: VaultFile = { encrypted: true, secrets: {} };

  constructor() {
    const userData = app.getPath('userData');
    fs.mkdirSync(userData, { recursive: true });
    this.vaultPath = path.join(userData, 'vault.enc.json');
    this.load();
  }

  public isEncryptionAvailable(): boolean {
    try {
      return safeStorage.isEncryptionAvailable();
    } catch {
      return false;
    }
  }

  private load(): void {
    try {
      if (!fs.existsSync(this.vaultPath)) {
        this.cache = { encrypted: this.isEncryptionAvailable(), secrets: {} };
        return;
      }
      const raw = fs.readFileSync(this.vaultPath, 'utf-8');
      const parsed = JSON.parse(raw) as VaultFile;
      this.cache = {
        encrypted: Boolean(parsed.encrypted),
        secrets: parsed.secrets ?? {},
      };
    } catch {
      this.cache = { encrypted: this.isEncryptionAvailable(), secrets: {} };
    }
  }

  private save(): void {
    fs.mkdirSync(path.dirname(this.vaultPath), { recursive: true });
    fs.writeFileSync(this.vaultPath, JSON.stringify(this.cache, null, 2), {
      encoding: 'utf-8',
      mode: 0o600,
    });
  }

  public setApiKey(provider: ProviderId, rawKey: string): void {
    const trimmed = rawKey.trim();
    if (!trimmed) {
      this.deleteApiKey(provider);
      return;
    }
    if (this.isEncryptionAvailable()) {
      const buf = safeStorage.encryptString(trimmed);
      this.cache.encrypted = true;
      this.cache.secrets[provider] = `enc:${buf.toString('base64')}`;
    } else {
      this.cache.encrypted = false;
      this.cache.secrets[provider] = `plain:${Buffer.from(trimmed, 'utf-8').toString('base64')}`;
    }
    this.save();
  }

  public getApiKey(provider: ProviderId): string | null {
    const stored = this.cache.secrets[provider];
    if (!stored) return null;
    try {
      if (stored.startsWith('enc:')) {
        if (!this.isEncryptionAvailable()) return null;
        const buf = Buffer.from(stored.slice(4), 'base64');
        return safeStorage.decryptString(buf);
      }
      if (stored.startsWith('plain:')) {
        return Buffer.from(stored.slice(6), 'base64').toString('utf-8');
      }
      return stored;
    } catch {
      return null;
    }
  }

  public deleteApiKey(provider: ProviderId): void {
    delete this.cache.secrets[provider];
    this.save();
  }

  public hasApiKey(provider: ProviderId): boolean {
    return Boolean(this.getApiKey(provider));
  }

  public getMaskedPreview(provider: ProviderId): string | undefined {
    const key = this.getApiKey(provider);
    if (!key) return undefined;
    if (key.length <= 10) return '••••••••';
    return `${key.slice(0, 6)}••••${key.slice(-4)}`;
  }
}
