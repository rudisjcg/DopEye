import { app, session } from 'electron';
import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  DebugEvalResult,
  DiagnosticItem,
  MemoryMetrics,
  OutputChannel,
  OutputLogLine,
  PortEntry,
  ProblemsSnapshot,
  TerminalDataEvent,
  TerminalExitEvent,
  TerminalSessionInfo,
} from '@shared/types';
import { findBinary, runCommandCapture } from '../providers/base';
import type { PersistentLogger } from './logger';

interface ActiveTerminal {
  info: TerminalSessionInfo;
  proc: ChildProcess;
}

export class WorkbenchService {
  private terminals = new Map<string, ActiveTerminal>();
  private outputLogs: OutputLogLine[] = [];
  private terminalCounter = 0;

  constructor(
    private broadcastTerminalData: (ev: TerminalDataEvent) => void,
    private broadcastTerminalExit: (ev: TerminalExitEvent) => void,
    private broadcastOutputLog: (line: OutputLogLine) => void,
    private logger?: PersistentLogger
  ) {}

  // --- Output Channels ---
  public log(
    channel: OutputChannel,
    level: OutputLogLine['level'],
    message: string
  ): OutputLogLine {
    const line: OutputLogLine = {
      id: crypto.randomUUID(),
      channel,
      level,
      message,
      timestamp: new Date().toISOString(),
    };
    this.outputLogs.push(line);
    if (this.outputLogs.length > 500) {
      this.outputLogs = this.outputLogs.slice(-500);
    }
    this.logger?.write(level, channel, message);
    this.broadcastOutputLog(line);
    return line;
  }

  public getOutputLogs(): OutputLogLine[] {
    return this.outputLogs;
  }

  public clearOutputLogs(): void {
    this.outputLogs = [];
  }

  // --- Multi-Tab Interactive Terminal ---
  public createTerminal(options: {
    shell?: 'powershell' | 'cmd';
    cwd: string;
  }): TerminalSessionInfo {
    const shell = options.shell ?? 'powershell';
    const cwd = fs.existsSync(options.cwd) ? options.cwd : process.cwd();
    const id = `term-${++this.terminalCounter}-${Date.now().toString(36)}`;
    const title = shell === 'cmd' ? `CMD #${this.terminalCounter}` : `PowerShell #${this.terminalCounter}`;

    const isWin = process.platform === 'win32';
    const bin = isWin
      ? shell === 'cmd'
        ? 'cmd.exe'
        : 'powershell.exe'
      : process.env.SHELL || '/bin/bash';
    const args = isWin
      ? shell === 'cmd'
        ? ['/Q', '/K', 'chcp 65001 >nul']
        : [
            '-NoLogo',
            '-NoProfile',
            '-NoExit',
            '-Command',
            '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $OutputEncoding = [System.Text.Encoding]::UTF8',
          ]
      : [];

    const proc = spawn(bin, args, {
      cwd,
      env: { ...process.env, FORCE_COLOR: '0', TERM: 'dumb' },
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const info: TerminalSessionInfo = {
      id,
      title,
      shell,
      cwd,
      pid: proc.pid,
      running: true,
      createdAt: new Date().toISOString(),
    };

    this.terminals.set(id, { info, proc });
    this.log('Terminal', 'info', `Sesión abierta: ${title} en ${cwd} (PID ${proc.pid ?? '?'})`);

    this.broadcastTerminalData({
      sessionId: id,
      stream: 'system',
      data: `[DopEyes ${title}] cwd: ${cwd}\n`,
    });

    proc.stdout?.on('data', (chunk: Buffer) => {
      this.broadcastTerminalData({
        sessionId: id,
        stream: 'stdout',
        data: chunk.toString('utf-8'),
      });
    });

    proc.stderr?.on('data', (chunk: Buffer) => {
      this.broadcastTerminalData({
        sessionId: id,
        stream: 'stderr',
        data: chunk.toString('utf-8'),
      });
    });

    proc.on('close', (code) => {
      const entry = this.terminals.get(id);
      if (entry) entry.info.running = false;
      this.broadcastTerminalExit({ sessionId: id, code });
      this.log('Terminal', 'info', `Sesión cerrada: ${title} (código ${code ?? 0})`);
    });

    return info;
  }

  public writeTerminal(sessionId: string, input: string): boolean {
    const term = this.terminals.get(sessionId);
    if (!term || !term.info.running || !term.proc.stdin?.writable) return false;
    const normalized = input.endsWith('\n') ? input : `${input}\r\n`;
    this.broadcastTerminalData({
      sessionId,
      stream: 'system',
      data: `> ${input.trimEnd()}\n`,
    });
    term.proc.stdin.write(normalized);
    return true;
  }

  public killTerminal(sessionId: string): boolean {
    const term = this.terminals.get(sessionId);
    if (!term) return false;
    try {
      if (process.platform === 'win32' && term.proc.pid) {
        spawn('taskkill', ['/PID', String(term.proc.pid), '/T', '/F'], {
          windowsHide: true,
          stdio: 'ignore',
        });
      } else {
        term.proc.kill();
      }
    } catch {
      // ignore
    }
    term.info.running = false;
    this.terminals.delete(sessionId);
    return true;
  }

  public killAllTerminals(): void {
    for (const id of Array.from(this.terminals.keys())) {
      this.killTerminal(id);
    }
  }

  public listTerminals(): TerminalSessionInfo[] {
    return Array.from(this.terminals.values()).map((t) => t.info);
  }

  // --- Problems Scanner (Real TypeScript / JSON Diagnostics) ---
  public async scanProblems(workspaceDir: string): Promise<ProblemsSnapshot> {
    const root = path.resolve(workspaceDir);
    const startMs = Date.now();
    const items: DiagnosticItem[] = [];
    let ranCommand = 'Validación local';

    // 1. Validate key JSON files
    for (const jsonName of ['package.json', 'tsconfig.json']) {
      const full = path.join(root, jsonName);
      if (fs.existsSync(full)) {
        try {
          JSON.parse(fs.readFileSync(full, 'utf-8'));
        } catch (err) {
          items.push({
            id: crypto.randomUUID(),
            severity: 'error',
            file: jsonName,
            line: 1,
            col: 1,
            code: 'JSON',
            message: err instanceof Error ? err.message : 'JSON inválido',
            source: 'json',
          });
        }
      }
    }

    // 2. Run local TypeScript compiler if tsconfig.json exists
    const tsconfig = path.join(root, 'tsconfig.json');
    if (fs.existsSync(tsconfig)) {
      const localTsc =
        process.platform === 'win32'
          ? path.join(root, 'node_modules', '.bin', 'tsc.cmd')
          : path.join(root, 'node_modules', '.bin', 'tsc');

      const cmd = fs.existsSync(localTsc) ? localTsc : 'npx';
      const args = fs.existsSync(localTsc)
        ? ['--noEmit', '--pretty', 'false']
        : ['--no-install', 'tsc', '--noEmit', '--pretty', 'false'];

      ranCommand = 'tsc --noEmit';
      this.log('CodeSampler', 'info', `Escaneando problemas con ${ranCommand} en ${root}...`);
      const res = await runCommandCapture(cmd, args, { cwd: root, timeoutMs: 40000 });
      const combined = `${res.stdout}\n${res.stderr}`;
      const tsLineRegex = /^(.+?)\((\d+),(\d+)\):\s+(error|warning)\s+(TS\d+):\s+(.+)$/;

      for (const rawLine of combined.split(/\r?\n/)) {
        const m = rawLine.trim().match(tsLineRegex);
        if (m) {
          items.push({
            id: crypto.randomUUID(),
            severity: m[4] === 'warning' ? 'warning' : 'error',
            file: m[1].replace(/\\/g, '/'),
            line: Number(m[2]),
            col: Number(m[3]),
            code: m[5],
            message: m[6],
            source: 'tsc',
          });
        }
      }
    }

    const errors = items.filter((i) => i.severity === 'error').length;
    const warnings = items.filter((i) => i.severity === 'warning').length;
    const durationMs = Date.now() - startMs;

    this.log(
      'CodeSampler',
      errors > 0 ? 'warn' : 'success',
      `Diagnóstico completado (${durationMs}ms): ${errors} errores, ${warnings} avisos`
    );

    return {
      workspaceDir: root,
      items,
      errors,
      warnings,
      ranCommand,
      durationMs,
      scannedAt: new Date().toISOString(),
    };
  }

  // --- Live Open Ports Scanner ---
  public async listOpenPorts(): Promise<PortEntry[]> {
    if (process.platform === 'win32') {
      const psScript = `
        $procs = @{};
        Get-Process -ErrorAction SilentlyContinue | ForEach-Object { $procs[$_.Id] = $_.ProcessName };
        Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
          Where-Object { $_.LocalPort -lt 49152 } |
          Select-Object LocalAddress, LocalPort, OwningProcess |
          Sort-Object LocalPort -Unique |
          ForEach-Object {
            [PSCustomObject]@{
              port = $_.LocalPort
              address = $_.LocalAddress
              pid = $_.OwningProcess
              processName = if ($procs.ContainsKey($_.OwningProcess)) { $procs[$_.OwningProcess] } else { 'unknown' }
            }
          } | ConvertTo-Json -Compress
      `;
      const res = await runCommandCapture(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', psScript],
        { timeoutMs: 10000 }
      );
      const raw = res.stdout.trim();
      if (!raw) return [];
      try {
        const parsed = JSON.parse(raw) as
          | { port: number; address: string; pid: number; processName: string }
          | Array<{ port: number; address: string; pid: number; processName: string }>;
        const arr = Array.isArray(parsed) ? parsed : [parsed];
        return arr
          .filter((x) => x && typeof x.port === 'number')
          .map((x) => ({
            port: x.port,
            address: x.address || '127.0.0.1',
            protocol: 'TCP',
            pid: x.pid,
            processName: x.processName || 'system',
            url: `http://localhost:${x.port}`,
          }))
          .sort((a, b) => a.port - b.port);
      } catch {
        return [];
      }
    }
    return [];
  }

  public async killPortProcess(pid: number): Promise<{ ok: boolean; message: string }> {
    if (!Number.isInteger(pid) || pid <= 4 || pid === process.pid) {
      return { ok: false, message: 'No está permitido detener este PID del sistema o DopEyes.' };
    }
    const res = await runCommandCapture('taskkill', ['/PID', String(pid), '/T', '/F'], {
      timeoutMs: 8000,
    });
    if (res.code === 0) {
      this.log('Main', 'warn', `Proceso PID ${pid} detenido desde panel Ports.`);
      return { ok: true, message: `Proceso PID ${pid} detenido.` };
    }
    return { ok: false, message: res.stderr.trim() || res.stdout.trim() || 'No se pudo detener el proceso.' };
  }

  public async startPortTunnel(
    port: number,
    preferred: 'cloudflared' | 'localtunnel' = 'cloudflared',
    cwd: string = process.cwd()
  ): Promise<{ ok: boolean; sessionId?: string; message: string }> {
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      return { ok: false, message: 'Invalid port number.' };
    }
    const cloudflaredBin = await findBinary('cloudflared');
    const useCloudflared = preferred === 'cloudflared' && Boolean(cloudflaredBin);
    const cmd = useCloudflared
      ? `cloudflared tunnel --url http://localhost:${port}`
      : `npx --yes localtunnel --port ${port}`;

    const term = this.createTerminal({ shell: 'powershell', cwd });
    setTimeout(() => {
      this.writeTerminal(term.id, cmd);
    }, 350);

    const msg = useCloudflared
      ? `Cloudflare Quick Tunnel started for localhost:${port} in ${term.title}`
      : `Localtunnel started for localhost:${port} in ${term.title} (install cloudflared for zero-interstitial URLs)`;
    this.log('Terminal', 'success', msg);
    return { ok: true, sessionId: term.id, message: msg };
  }

  // --- Memory Metrics & RAM Optimization ---
  public getMemoryMetrics(): MemoryMetrics {
    const metrics = app.getAppMetrics();
    let mainKb = 0;
    let rendererKb = 0;
    let gpuKb = 0;
    let otherKb = 0;

    for (const m of metrics) {
      const kb = m.memory?.workingSetSize ?? 0;
      if (m.type === 'Browser') mainKb += kb;
      else if (m.type === 'Tab') rendererKb += kb;
      else if (m.type === 'GPU') gpuKb += kb;
      else otherKb += kb;
    }

    const toMb = (kb: number) => Math.round(kb / 1024);
    const mainMb = toMb(mainKb);
    const rendererMb = toMb(rendererKb);
    const gpuMb = toMb(gpuKb);
    const otherMb = toMb(otherKb);

    return {
      totalMb: mainMb + rendererMb + gpuMb + otherMb,
      mainMb,
      rendererMb,
      gpuMb,
      otherMb,
      processCount: metrics.length,
      sampledAt: new Date().toISOString(),
    };
  }

  public async optimizeMemory(): Promise<{ metrics: MemoryMetrics; message: string }> {
    const before = this.getMemoryMetrics();
    try {
      await session.defaultSession.clearCache();
      await session.defaultSession.clearCodeCaches({});
      const wvSession = session.fromPartition('persist:dopeyes-webview');
      await wvSession.clearCache();
      await wvSession.clearCodeCaches({});
    } catch {
      // ignore cache errors
    }

    if (typeof global.gc === 'function') {
      try {
        global.gc();
      } catch {
        // ignore
      }
    }

    const after = this.getMemoryMetrics();
    const diff = before.totalMb - after.totalMb;
    const msg =
      diff > 0
        ? `Cachés liberadas: ${before.totalMb} MB → ${after.totalMb} MB (-${diff} MB)`
        : `Cachés de Chromium y WebView limpiadas (${after.totalMb} MB activos).`;
    this.log('Main', 'success', msg);
    return { metrics: after, message: msg };
  }

  // --- Safe Debug Console Evaluator ---
  public async evalDebugCommand(
    rawCmd: string,
    inspectors: {
      getStatusSummary: () => unknown;
      getBrainSummary: () => unknown;
      getMissionsSummary: () => unknown;
      getActivitiesSummary: () => unknown;
    }
  ): Promise<DebugEvalResult> {
    const cmd = rawCmd.trim().toLowerCase();
    const ts = new Date().toISOString();

    if (!cmd || cmd === 'help') {
      return {
        ok: true,
        timestamp: ts,
        output: [
          'Comandos de Debug Console:',
          '  status      - Estado de las 5 suscripciones IA y modelos activos',
          '  memory      - Desglose real de RAM por proceso (Main/Renderer/GPU/WebView)',
          '  gc          - Limpiar cachés de Chromium/WebView y liberar memoria',
          '  brain       - Resumen del Cerebro del Proyecto indexado',
          '  missions    - Misiones recientes y su estado',
          '  activities  - Últimas ejecuciones de agentes y sub-agentes',
          '  ports       - Puertos TCP en escucha en tu máquina',
          '  terminals   - Sesiones de terminal activas',
        ].join('\n'),
      };
    }

    if (cmd === 'memory' || cmd === 'ram') {
      return { ok: true, timestamp: ts, output: JSON.stringify(this.getMemoryMetrics(), null, 2) };
    }
    if (cmd === 'gc' || cmd === 'optimize') {
      const res = await this.optimizeMemory();
      return { ok: true, timestamp: ts, output: `${res.message}\n${JSON.stringify(res.metrics, null, 2)}` };
    }
    if (cmd === 'status') {
      return { ok: true, timestamp: ts, output: JSON.stringify(inspectors.getStatusSummary(), null, 2) };
    }
    if (cmd === 'brain') {
      return { ok: true, timestamp: ts, output: JSON.stringify(inspectors.getBrainSummary(), null, 2) };
    }
    if (cmd === 'missions') {
      return { ok: true, timestamp: ts, output: JSON.stringify(inspectors.getMissionsSummary(), null, 2) };
    }
    if (cmd === 'activities') {
      return { ok: true, timestamp: ts, output: JSON.stringify(inspectors.getActivitiesSummary(), null, 2) };
    }
    if (cmd === 'ports') {
      const ports = await this.listOpenPorts();
      return { ok: true, timestamp: ts, output: JSON.stringify(ports, null, 2) };
    }
    if (cmd === 'terminals') {
      return { ok: true, timestamp: ts, output: JSON.stringify(this.listTerminals(), null, 2) };
    }

    return {
      ok: false,
      timestamp: ts,
      output: `Comando no reconocido: "${rawCmd}". Escribe "help" para ver los comandos de inspección.`,
    };
  }
}
