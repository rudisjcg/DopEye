import { execFile, spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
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

/**
 * Resolves npm/pnpm `.cmd` shims on Windows directly to their underlying `.exe`
 * or `node <script.js>` entrypoint so we bypass `cmd.exe` (which enforces an
 * 8,191-character command line limit and mangles newlines/special characters).
 */
function resolveWindowsCmdShim(binPath: string): { command: string; prefixArgs: string[]; viaCmd: boolean } {
  const isCmd = process.platform === 'win32' && /\.(cmd|bat)$/i.test(binPath);
  if (!isCmd) {
    return { command: binPath, prefixArgs: [], viaCmd: false };
  }

  try {
    if (fs.existsSync(binPath)) {
      const content = fs.readFileSync(binPath, 'utf-8');
      const dir = path.dirname(binPath);

      // Pattern 1: direct native .exe shim, e.g. "%dp0%\node_modules\...\claude.exe" %*
      const exeMatch = content.match(/"(?:%dp0%|%~dp0)[\\/]?([^"]+\.exe)"\s+%\*/i);
      if (exeMatch?.[1]) {
        const exePath = path.resolve(dir, exeMatch[1]);
        if (fs.existsSync(exePath)) {
          return { command: exePath, prefixArgs: [], viaCmd: false };
        }
      }

      // Pattern 2: node JS shim, e.g. "%_prog%" "%dp0%\node_modules\...\codex.js" %*
      const jsMatch = content.match(
        /(?:"%_prog%"|node(?:\.exe)?"?)\s+"(?:%dp0%|%~dp0)[\\/]?([^"]+\.(?:js|cjs|mjs))"\s+%\*/i
      );
      if (jsMatch?.[1]) {
        const scriptPath = path.resolve(dir, jsMatch[1]);
        if (fs.existsSync(scriptPath)) {
          const localNode = path.join(dir, 'node.exe');
          const nodeCmd = fs.existsSync(localNode) ? localNode : 'node';
          return { command: nodeCmd, prefixArgs: [scriptPath], viaCmd: false };
        }
      }
    }
  } catch {
    // Fall back to cmd.exe if reading/parsing shim fails
  }

  return { command: binPath, prefixArgs: [], viaCmd: true };
}

export function writeTempPromptFile(
  prefix: string,
  content: string
): { filePath: string; cleanup: () => void } {
  const fileName = `dopeyes-${prefix}-${crypto.randomUUID()}.txt`;
  const filePath = path.join(os.tmpdir(), fileName);
  fs.writeFileSync(filePath, content, 'utf-8');
  let cleaned = false;
  return {
    filePath,
    cleanup: () => {
      if (cleaned) return;
      cleaned = true;
      try {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      } catch {
        // ignore cleanup errors
      }
    },
  };
}

export function runCommandCapture(
  cmd: string,
  args: string[],
  options?: { cwd?: string; timeoutMs?: number; env?: NodeJS.ProcessEnv }
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const resolved = resolveWindowsCmdShim(cmd);
    const fullArgs = [...resolved.prefixArgs, ...args];
    const child = resolved.viaCmd
      ? spawn('cmd.exe', ['/d', '/s', '/c', resolved.command, ...fullArgs], {
          cwd: options?.cwd,
          env: { ...process.env, ...options?.env },
          windowsHide: true,
        })
      : execFile(
          resolved.command,
          fullArgs,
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

    if (resolved.viaCmd) {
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
  const resolved = resolveWindowsCmdShim(binPath);
  const fullArgs = [...resolved.prefixArgs, ...args];
  if (resolved.viaCmd) {
    return spawn('cmd.exe', ['/d', '/s', '/c', resolved.command, ...fullArgs], {
      cwd,
      env: { ...process.env, ...env },
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
  }
  return spawn(resolved.command, fullArgs, {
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
