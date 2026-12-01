import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { CodeChangeFile, CodeSamplerSnapshot } from '@shared/types';
import { runCommandCapture } from '../providers/base';

const IGNORE_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'dist-electron',
  'build',
  'release',
  '.next',
  '.dopeyes',
  '__pycache__',
]);

const MAX_SNAPSHOT_BYTES = 200 * 1024;
const MAX_SNAPSHOT_FILES = 400;

function guessLanguage(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const map: Record<string, string> = {
    '.ts': 'typescript',
    '.tsx': 'tsx',
    '.js': 'javascript',
    '.jsx': 'jsx',
    '.json': 'json',
    '.css': 'css',
    '.html': 'html',
    '.md': 'markdown',
    '.py': 'python',
    '.rs': 'rust',
    '.go': 'go',
    '.cs': 'csharp',
  };
  return map[ext] || 'text';
}

function countDiffStats(diff: string): { additions: number; deletions: number } {
  let additions = 0;
  let deletions = 0;
  for (const line of diff.split(/\r?\n/)) {
    if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('@@')) continue;
    if (line.startsWith('+')) additions++;
    else if (line.startsWith('-')) deletions++;
  }
  return { additions, deletions };
}

function buildSimpleUnifiedDiff(filePath: string, oldText: string, newText: string): string {
  const oldLines = oldText ? oldText.split(/\r?\n/) : [];
  const newLines = newText ? newText.split(/\r?\n/) : [];
  const out: string[] = [`--- a/${filePath}`, `+++ b/${filePath}`];

  // Fast prefix/suffix trim + line diff
  let start = 0;
  while (start < oldLines.length && start < newLines.length && oldLines[start] === newLines[start]) {
    start++;
  }
  let endOld = oldLines.length - 1;
  let endNew = newLines.length - 1;
  while (endOld >= start && endNew >= start && oldLines[endOld] === newLines[endNew]) {
    endOld--;
    endNew--;
  }

  const ctxStart = Math.max(0, start - 3);
  const ctxEndOld = Math.min(oldLines.length - 1, endOld + 3);
  const ctxEndNew = Math.min(newLines.length - 1, endNew + 3);

  out.push(
    `@@ -${ctxStart + 1},${Math.max(0, ctxEndOld - ctxStart + 1)} +${ctxStart + 1},${Math.max(0, ctxEndNew - ctxStart + 1)} @@`
  );

  for (let i = ctxStart; i < start; i++) {
    out.push(` ${oldLines[i]}`);
  }
  for (let i = start; i <= endOld; i++) {
    out.push(`-${oldLines[i]}`);
  }
  for (let i = start; i <= endNew; i++) {
    out.push(`+${newLines[i]}`);
  }
  for (let i = endNew + 1; i <= ctxEndNew; i++) {
    out.push(` ${newLines[i]}`);
  }

  return out.join('\n');
}

function scanTextFiles(root: string, rel = '', acc = new Map<string, { hash: string; content: string }>()): Map<string, { hash: string; content: string }> {
  if (acc.size >= MAX_SNAPSHOT_FILES) return acc;
  const dir = path.join(root, rel);
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return acc;
  }

  for (const e of entries) {
    if (acc.size >= MAX_SNAPSHOT_FILES) break;
    if (e.isDirectory()) {
      if (IGNORE_DIRS.has(e.name) || e.name.startsWith('.')) continue;
      scanTextFiles(root, rel ? path.join(rel, e.name) : e.name, acc);
    } else if (e.isFile()) {
      const full = path.join(dir, e.name);
      try {
        const stat = fs.statSync(full);
        if (stat.size > MAX_SNAPSHOT_BYTES) continue;
        const buf = fs.readFileSync(full);
        // Skip binary files containing null bytes
        if (buf.includes(0)) continue;
        const content = buf.toString('utf-8');
        const hash = crypto.createHash('sha1').update(buf).digest('hex');
        const relPath = (rel ? path.join(rel, e.name) : e.name).replace(/\\/g, '/');
        acc.set(relPath, { hash, content });
      } catch {
        // skip
      }
    }
  }
  return acc;
}

export class CodeSamplerService {
  private baselines = new Map<string, Map<string, { hash: string; content: string }>>();

  public async captureBaseline(workspaceDir: string): Promise<CodeSamplerSnapshot> {
    const root = path.resolve(workspaceDir);
    const snap = scanTextFiles(root);
    this.baselines.set(root, snap);
    return this.getChanges(root);
  }

  public async getChanges(workspaceDir: string): Promise<CodeSamplerSnapshot> {
    const root = path.resolve(workspaceDir);
    const gitCheck = await runCommandCapture('git', ['rev-parse', '--is-inside-work-tree'], {
      cwd: root,
      timeoutMs: 5000,
    });
    const isGitRepo = gitCheck.code === 0 && gitCheck.stdout.trim() === 'true';

    if (isGitRepo) {
      const branchRes = await runCommandCapture('git', ['branch', '--show-current'], {
        cwd: root,
        timeoutMs: 4000,
      });
      const statusRes = await runCommandCapture('git', ['status', '--porcelain'], {
        cwd: root,
        timeoutMs: 8000,
      });

      const files: CodeChangeFile[] = [];
      let totalAdditions = 0;
      let totalDeletions = 0;

      const lines = statusRes.stdout
        .split(/\r?\n/)
        .map((l) => l.trimEnd())
        .filter(Boolean);

      for (const rawLine of lines.slice(0, 80)) {
        const code = rawLine.slice(0, 2);
        const relPath = rawLine.slice(3).replace(/^"|"$/g, '').trim();
        if (!relPath || relPath.startsWith('.dopeyes/')) continue;

        let status: CodeChangeFile['status'] = 'modified';
        if (code === '??') status = 'untracked';
        else if (code.includes('A')) status = 'added';
        else if (code.includes('D')) status = 'deleted';
        else if (code.includes('R')) status = 'renamed';

        let diff = '';
        if (status === 'untracked') {
          const full = path.join(root, relPath);
          try {
            if (fs.existsSync(full) && fs.statSync(full).isFile()) {
              const content = fs.readFileSync(full, 'utf-8');
              diff = buildSimpleUnifiedDiff(relPath, '', content.slice(0, 35000));
            }
          } catch {
            diff = `+++ b/${relPath} (archivo binario o no legible)`;
          }
        } else {
          const dUnstaged = await runCommandCapture('git', ['diff', '--', relPath], {
            cwd: root,
            timeoutMs: 6000,
          });
          const dStaged = await runCommandCapture('git', ['diff', '--cached', '--', relPath], {
            cwd: root,
            timeoutMs: 6000,
          });
          diff = [dStaged.stdout, dUnstaged.stdout].filter(Boolean).join('\n').trim();
        }

        const stats = countDiffStats(diff);
        totalAdditions += stats.additions;
        totalDeletions += stats.deletions;

        files.push({
          path: relPath,
          status,
          additions: stats.additions,
          deletions: stats.deletions,
          diff: diff || '(Sin diff textual disponible)',
          language: guessLanguage(relPath),
        });
      }

      return {
        workspaceDir: root,
        isGitRepo: true,
        branch: branchRes.stdout.trim() || 'HEAD',
        hasBaseline: this.baselines.has(root),
        files,
        totalAdditions,
        totalDeletions,
        capturedAt: new Date().toISOString(),
      };
    }

    // Non-git fallback using local snapshot baseline
    let baseline = this.baselines.get(root);
    if (!baseline) {
      baseline = scanTextFiles(root);
      this.baselines.set(root, baseline);
    }
    const current = scanTextFiles(root);
    const files: CodeChangeFile[] = [];
    let totalAdditions = 0;
    let totalDeletions = 0;

    for (const [relPath, cur] of current.entries()) {
      const prev = baseline.get(relPath);
      if (!prev) {
        const diff = buildSimpleUnifiedDiff(relPath, '', cur.content);
        const stats = countDiffStats(diff);
        totalAdditions += stats.additions;
        files.push({
          path: relPath,
          status: 'added',
          additions: stats.additions,
          deletions: 0,
          diff,
          language: guessLanguage(relPath),
        });
      } else if (prev.hash !== cur.hash) {
        const diff = buildSimpleUnifiedDiff(relPath, prev.content, cur.content);
        const stats = countDiffStats(diff);
        totalAdditions += stats.additions;
        totalDeletions += stats.deletions;
        files.push({
          path: relPath,
          status: 'modified',
          additions: stats.additions,
          deletions: stats.deletions,
          diff,
          language: guessLanguage(relPath),
        });
      }
    }

    for (const [relPath, prev] of baseline.entries()) {
      if (!current.has(relPath)) {
        const diff = buildSimpleUnifiedDiff(relPath, prev.content, '');
        const stats = countDiffStats(diff);
        totalDeletions += stats.deletions;
        files.push({
          path: relPath,
          status: 'deleted',
          additions: 0,
          deletions: stats.deletions,
          diff,
          language: guessLanguage(relPath),
        });
      }
    }

    return {
      workspaceDir: root,
      isGitRepo: false,
      hasBaseline: true,
      files,
      totalAdditions,
      totalDeletions,
      capturedAt: new Date().toISOString(),
    };
  }

  public async revertFile(
    workspaceDir: string,
    relPath: string
  ): Promise<{ ok: boolean; message: string }> {
    const root = path.resolve(workspaceDir);
    const full = path.resolve(root, relPath);
    if (!full.toLowerCase().startsWith(root.toLowerCase())) {
      return { ok: false, message: 'Ruta fuera del workspace.' };
    }

    const gitCheck = await runCommandCapture('git', ['rev-parse', '--is-inside-work-tree'], {
      cwd: root,
      timeoutMs: 4000,
    });
    if (gitCheck.code === 0 && gitCheck.stdout.trim() === 'true') {
      const res = await runCommandCapture('git', ['checkout', '--', relPath], {
        cwd: root,
        timeoutMs: 6000,
      });
      if (res.code === 0) {
        return { ok: true, message: `Archivo revertido vía Git: ${relPath}` };
      }
      return { ok: false, message: res.stderr || 'No se pudo revertir (puede ser archivo nuevo sin trackear).' };
    }

    const baseline = this.baselines.get(root);
    const prev = baseline?.get(relPath);
    if (prev) {
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, prev.content, 'utf-8');
      return { ok: true, message: `Archivo restaurado al baseline local: ${relPath}` };
    }

    return { ok: false, message: 'No hay versión previa guardada para revertir este archivo.' };
  }

  public readWorkspaceFile(
    workspaceDir: string,
    relPath: string
  ): { content: string; language: string } {
    const root = path.resolve(workspaceDir);
    const full = path.resolve(root, relPath);
    if (!full.toLowerCase().startsWith(root.toLowerCase())) {
      throw new Error('Acceso denegado fuera del workspace.');
    }
    const content = fs.readFileSync(full, 'utf-8');
    return { content, language: guessLanguage(relPath) };
  }
}
