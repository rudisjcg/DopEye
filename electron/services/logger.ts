import { app } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { LogFilesInfo } from '@shared/types';

const MAX_LOG_BYTES = 2 * 1024 * 1024; // 2 MB auto-rotation

export class PersistentLogger {
  private logsDir: string;
  private errorLogPath: string;
  private fullLogPath: string;
  private errorCount = 0;
  private warnCount = 0;
  private recentErrors: string[] = [];

  constructor() {
    const userData = app.getPath('userData');
    this.logsDir = path.join(userData, 'logs');
    fs.mkdirSync(this.logsDir, { recursive: true });
    this.errorLogPath = path.join(this.logsDir, 'errors-warnings.log');
    this.fullLogPath = path.join(this.logsDir, 'dopeyes.log');
    this.hydrateRecentFromDisk();
    this.write('info', 'Logger', `DopEyes session started (v${app.getVersion()} · ${process.platform} ${os.release()})`);
  }

  private hydrateRecentFromDisk(): void {
    try {
      if (!fs.existsSync(this.errorLogPath)) return;
      const raw = fs.readFileSync(this.errorLogPath, 'utf-8');
      const lines = raw.split(/\r?\n/).filter(Boolean);
      this.recentErrors = lines.slice(-60);
      for (const line of lines.slice(-300)) {
        if (line.includes('[ERROR]')) this.errorCount++;
        else if (line.includes('[WARN]')) this.warnCount++;
      }
    } catch {
      // ignore disk read issues on startup
    }
  }

  private rotateIfTooLarge(filePath: string): void {
    try {
      if (!fs.existsSync(filePath)) return;
      const stat = fs.statSync(filePath);
      if (stat.size >= MAX_LOG_BYTES) {
        const backup = `${filePath}.prev`;
        if (fs.existsSync(backup)) fs.unlinkSync(backup);
        fs.renameSync(filePath, backup);
      }
    } catch {
      // ignore
    }
  }

  public write(
    level: 'info' | 'warn' | 'error' | 'success',
    source: string,
    message: string,
    extra?: string
  ): void {
    const ts = new Date().toISOString();
    const tag = level.toUpperCase();
    const cleanMsg = message.replace(/\r?\n/g, ' | ').trim();
    const entry = extra
      ? `[${ts}] [${tag}] [${source}] ${cleanMsg} :: ${extra.replace(/\r?\n/g, ' | ').slice(0, 600)}`
      : `[${ts}] [${tag}] [${source}] ${cleanMsg}`;

    try {
      this.rotateIfTooLarge(this.fullLogPath);
      fs.appendFileSync(this.fullLogPath, `${entry}\n`, 'utf-8');
    } catch {
      // ignore
    }

    if (level === 'error' || level === 'warn') {
      if (level === 'error') this.errorCount++;
      else this.warnCount++;
      this.recentErrors.push(entry);
      if (this.recentErrors.length > 80) {
        this.recentErrors = this.recentErrors.slice(-80);
      }
      try {
        this.rotateIfTooLarge(this.errorLogPath);
        fs.appendFileSync(this.errorLogPath, `${entry}\n`, 'utf-8');
      } catch {
        // ignore
      }
    }
  }

  public getLogsDir(): string {
    return this.logsDir;
  }

  public getInfo(): LogFilesInfo {
    return {
      logsDir: this.logsDir,
      errorLogPath: this.errorLogPath,
      fullLogPath: this.fullLogPath,
      errorCount: this.errorCount,
      warnCount: this.warnCount,
      recentErrors: [...this.recentErrors.slice(-40)],
    };
  }

  public exportDiagnosticReport(extraContext?: {
    workspaceDir?: string;
    connectedProviders?: string[];
  }): { ok: boolean; filePath: string; content: string } {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const outPath = path.join(this.logsDir, `diagnostic-report-${stamp}.md`);
    const lines = [
      '# DopEyes Diagnostic & Error Report',
      '',
      `- Generated: ${new Date().toISOString()}`,
      `- App Version: ${app.getVersion()}`,
      `- Platform: ${process.platform} (${os.arch()}) ${os.release()}`,
      `- Electron: ${process.versions.electron} | Node: ${process.versions.node}`,
      `- UserData Dir: \`${app.getPath('userData')}\``,
      `- Logs Dir: \`${this.logsDir}\``,
      `- Workspace: \`${extraContext?.workspaceDir || 'N/A'}\``,
      `- Connected Providers: ${extraContext?.connectedProviders?.join(', ') || 'None'}`,
      `- Session Totals: ${this.errorCount} errors, ${this.warnCount} warnings`,
      '',
      '## Recent Errors & Warnings',
      '```log',
      ...(this.recentErrors.length > 0 ? this.recentErrors.slice(-60) : ['(No errors or warnings recorded)']),
      '```',
      '',
    ];
    const content = lines.join('\n');
    try {
      fs.writeFileSync(outPath, content, 'utf-8');
    } catch {
      // still return content
    }
    return { ok: true, filePath: outPath, content };
  }
}
