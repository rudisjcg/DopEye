import { execFile, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  ExecutionRequest,
  ExecutionResult,
  ProviderConfig,
  ProviderId,
  ProviderStatus,
  StreamEvent,
} from '@shared/types';
import type { SecretVault } from '../security/vault';
import type { LocalStore } from '../storage/store';

export type EmitEventFn = (event: StreamEvent) => void;

export interface ProviderContext {
  vault: SecretVault;
  store: LocalStore;
  registerCancel: (runId: string, cancelFn: () => void) => void;
  unregisterCancel: (runId: string) => void;
}

export interface ProviderAdapter {
  id: ProviderId;
  checkStatus(config: ProviderConfig, ctx: ProviderContext): Promise<ProviderStatus>;
  startOAuthLogin?(config: ProviderConfig): Promise<{ ok: boolean; message: string }>;
  logoutCli?(config: ProviderConfig): Promise<{ ok: boolean; message: string }>;
  installCli?(): Promise<{ ok: boolean; message: string }>;
  execute(
    req: ExecutionRequest,
    config: ProviderConfig,
    ctx: ProviderContext,
    emit: EmitEventFn
  ): Promise<ExecutionResult>;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function makeEvent(
  req: ExecutionRequest,
  runId: string,
  partial: Omit<StreamEvent, 'runId' | 'provider' | 'missionId' | 'stepId' | 'timestamp'>
): StreamEvent {
  return {
    runId,
    missionId: req.missionId,
    stepId: req.stepId,
    provider: req.provider,
    timestamp: nowIso(),
    ...partial,
  };
}

export function runCommandCapture(
  cmd: string,
  args: string[],
  options?: { cwd?: string; timeoutMs?: number; env?: NodeJS.ProcessEnv }
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const isCmd = /\.(cmd|bat)$/i.test(cmd);
    const child = isCmd
      ? spawn('cmd.exe', ['/d', '/s', '/c', cmd, ...args], {
          cwd: options?.cwd,
          env: { ...process.env, ...options?.env },
          windowsHide: true,
        })
      : execFile(
          cmd,
          args,
          {
            cwd: options?.cwd,
            timeout: options?.timeoutMs ?? 12000,
            env: { ...process.env, ...options?.env },
            windowsHide: true,
            maxBuffer: 4 * 1024 * 1024,
          },
          (err, stdout, stderr) => {
            const code =
              err && typeof (err as NodeJS.ErrnoException & { code?: number }).code === 'number'
                ? ((err as unknown as { code: number }).code ?? 1)
                : err
                  ? 1
                  : 0;
            resolve({ code, stdout: stdout ?? '', stderr: stderr ?? '' });
          }
        );

    if (isCmd) {
      let stdout = '';
      let stderr = '';
      const timer = setTimeout(() => {
        try {
          child.kill();
        } catch {
          // ignore
        }
        resolve({ code: 1, stdout, stderr: stderr || 'Timeout' });
      }, options?.timeoutMs ?? 12000);

      child.stdout?.on('data', (d) => (stdout += d.toString()));
      child.stderr?.on('data', (d) => (stderr += d.toString()));
      child.on('error', (err) => {
        clearTimeout(timer);
        resolve({ code: 1, stdout, stderr: err.message });
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        resolve({ code: code ?? 1, stdout, stderr });
      });
    }
  });
}

export async function findBinary(binaryName: string, customPath?: string): Promise<string | null> {
  if (customPath && fs.existsSync(customPath)) {
    return customPath;
  }

  const home = os.homedir();
  const candidates =
    process.platform === 'win32'
      ? [
          path.join(home, '.local', 'bin', `${binaryName}.exe`),
          path.join(home, 'AppData', 'Roaming', 'npm', `${binaryName}.cmd`),
          path.join(home, 'AppData', 'Local', 'pnpm', `${binaryName}.cmd`),
        ]
      : [
          path.join(home, '.local', 'bin', binaryName),
          `/usr/local/bin/${binaryName}`,
        ];

  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }

  const locator = process.platform === 'win32' ? 'where.exe' : 'which';
  const res = await runCommandCapture(locator, [binaryName], { timeoutMs: 5000 });
  if (res.code === 0 && res.stdout.trim()) {
    const lines = res.stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    // Prefer .exe over .cmd/.ps1 on Windows
    const exe = lines.find((l) => /\.exe$/i.test(l));
    if (exe) return exe;
    const cmd = lines.find((l) => /\.cmd$/i.test(l));
    if (cmd) return cmd;
    return lines[0] ?? null;
  }

  return null;
}

export function launchInteractiveTerminal(title: string, command: string): void {
  if (process.platform === 'win32') {
    const child = spawn(
      'cmd.exe',
      ['/c', 'start', title, 'cmd.exe', '/k', command],
      {
        detached: true,
        stdio: 'ignore',
        windowsHide: false,
      }
    );
    child.unref();
  } else {
    const child = spawn('sh', ['-c', command], {
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
  }
}

export function spawnCliProcess(
  binPath: string,
  args: string[],
  cwd?: string,
  env?: NodeJS.ProcessEnv
): ChildProcess {
  const isCmd = /\.(cmd|bat)$/i.test(binPath);
  if (isCmd) {
    return spawn('cmd.exe', ['/d', '/s', '/c', binPath, ...args], {
      cwd,
      env: { ...process.env, ...env },
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
  }
  return spawn(binPath, args, {
    cwd,
    env: { ...process.env, ...env },
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

export async function readSseStream(
  response: Response,
  onData: (data: string) => void,
  signal?: AbortSignal
): Promise<void> {
  if (!response.body) return;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      if (signal?.aborted) break;
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith(':')) continue;
        if (trimmed.startsWith('data:')) {
          const data = trimmed.slice(5).trim();
          if (data) onData(data);
        }
      }
    }
    if (buffer.trim().startsWith('data:')) {
      const data = buffer.trim().slice(5).trim();
      if (data) onData(data);
    }
  } finally {
    reader.releaseLock();
  }
}
