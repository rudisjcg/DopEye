import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  BrainFileNode,
  BrainQueryResult,
  BrainSymbol,
  BrainThread,
  ProjectBrain,
} from '@shared/types';
import { isSensitiveFileName, redactSecrets } from '../security/redactor';

const IGNORE_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'dist-electron',
  'build',
  'release',
  '.next',
  '.nuxt',
  '.vite',
  '.cache',
  '.dopeyes',
  'coverage',
  '__pycache__',
  '.venv',
  'venv',
  'target',
  'bin',
  'obj',
]);

const CODE_EXTENSIONS: Record<string, string> = {
  '.ts': 'typescript',
  '.tsx': 'tsx',
  '.js': 'javascript',
  '.jsx': 'jsx',
  '.mjs': 'javascript',
  '.cjs': 'javascript',
  '.py': 'python',
  '.rs': 'rust',
  '.go': 'go',
  '.cs': 'csharp',
  '.java': 'java',
  '.css': 'css',
  '.scss': 'scss',
  '.html': 'html',
  '.json': 'json',
  '.sql': 'sql',
  '.md': 'markdown',
};

const MAX_FILE_BYTES = 260 * 1024;
const MAX_FILES = 600;

function walkFiles(rootDir: string, relDir = '', out: string[] = []): string[] {
  if (out.length >= MAX_FILES) return out;
  const fullDir = path.join(rootDir, relDir);
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(fullDir, { withFileTypes: true });
  } catch {
    return out;
  }

  for (const entry of entries) {
    if (out.length >= MAX_FILES) break;
    if (entry.isDirectory()) {
      if (IGNORE_DIRS.has(entry.name) || entry.name.startsWith('.')) continue;
      walkFiles(rootDir, relDir ? path.join(relDir, entry.name) : entry.name, out);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (!CODE_EXTENSIONS[ext]) continue;
      if (isSensitiveFileName(entry.name)) continue;
      if (entry.name.endsWith('.min.js') || entry.name.endsWith('lock.json')) continue;
      const fullPath = path.join(fullDir, entry.name);
      try {
        const stat = fs.statSync(fullPath);
        if (stat.size <= MAX_FILE_BYTES) {
          const relPath = (relDir ? path.join(relDir, entry.name) : entry.name).replace(/\\/g, '/');
          out.push(relPath);
        }
      } catch {
        // skip unreadable
      }
    }
  }
  return out;
}

function detectStack(workspaceDir: string, files: string[]): string[] {
  const stack = new Set<string>();
  const pkgPath = path.join(workspaceDir, 'package.json');
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
      if (deps.electron) stack.add('Electron');
      if (deps.react) stack.add('React');
      if (deps.next) stack.add('Next.js');
      if (deps.vue) stack.add('Vue');
      if (deps.vite) stack.add('Vite');
      if (deps.typescript) stack.add('TypeScript');
      if (deps.tailwindcss) stack.add('Tailwind CSS');
      if (deps.three) stack.add('Three.js');
      if (deps['framer-motion']) stack.add('Framer Motion');
      if (deps.express || deps.fastify) stack.add('Node API');
    } catch {
      // ignore
    }
  }
  if (files.some((f) => f.endsWith('.py'))) stack.add('Python');
  if (files.some((f) => f.endsWith('.rs'))) stack.add('Rust');
  if (files.some((f) => f.endsWith('.go'))) stack.add('Go');
  if (files.some((f) => f.endsWith('.cs'))) stack.add('C# / .NET');
  if (stack.size === 0 && files.some((f) => f.endsWith('.ts') || f.endsWith('.tsx'))) {
    stack.add('TypeScript');
  }
  return Array.from(stack);
}

function extractImports(content: string): string[] {
  const imports = new Set<string>();
  const importRegex = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  const requireRegex = /require\(\s*['"]([^'"]+)['"]\s*\)/g;
  const pyImportRegex = /^(?:from\s+([\w.]+)\s+import|import\s+([\w.]+))/gm;

  let m: RegExpExecArray | null;
  while ((m = importRegex.exec(content)) !== null) imports.add(m[1]);
  while ((m = requireRegex.exec(content)) !== null) imports.add(m[1]);
  while ((m = pyImportRegex.exec(content)) !== null) imports.add(m[1] || m[2]);
  return Array.from(imports).slice(0, 40);
}

function extractSymbols(relPath: string, content: string, language: string): BrainSymbol[] {
  const symbols: BrainSymbol[] = [];
  const lines = content.split(/\r?\n/);

  const pushUnique = (sym: Omit<BrainSymbol, 'id' | 'calls'>) => {
    if (!sym.name || sym.name.length < 2) return;
    if (symbols.some((s) => s.name === sym.name && s.line === sym.line)) return;
    symbols.push({
      ...sym,
      id: `${relPath}#${sym.name}:${sym.line}`,
      calls: [],
    });
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    const lineNum = i + 1;
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('#')) {
      continue;
    }

    if (['typescript', 'tsx', 'javascript', 'jsx'].includes(language)) {
      // IPC handle
      const ipcMatch = trimmed.match(/ipcMain\.handle\(\s*['"]([^'"]+)['"]/);
      if (ipcMatch) {
        pushUnique({
          name: ipcMatch[1],
          kind: 'ipc',
          filePath: relPath,
          line: lineNum,
          signature: trimmed.slice(0, 110),
          exported: true,
        });
        continue;
      }

      // Express / Fastify route
      const routeMatch = trimmed.match(/\.(get|post|put|delete|patch)\(\s*['"]([^'"]+)['"]/i);
      if (routeMatch && /app|router|server/i.test(trimmed)) {
        pushUnique({
          name: `${routeMatch[1].toUpperCase()} ${routeMatch[2]}`,
          kind: 'route',
          filePath: relPath,
          line: lineNum,
          signature: trimmed.slice(0, 110),
          exported: true,
        });
        continue;
      }

      // Function declarations
      const fnMatch = trimmed.match(
        /^(export\s+(?:default\s+)?)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)/
      );
      if (fnMatch) {
        const name = fnMatch[2];
        const kind: BrainSymbol['kind'] =
          /^use[A-Z]/.test(name)
            ? 'hook'
            : /^[A-Z]/.test(name) && (language === 'tsx' || language === 'jsx')
              ? 'component'
              : 'function';
        pushUnique({
          name,
          kind,
          filePath: relPath,
          line: lineNum,
          signature: trimmed.slice(0, 120),
          exported: Boolean(fnMatch[1]),
        });
        continue;
      }

      // Class declarations
      const clsMatch = trimmed.match(/^(export\s+(?:default\s+)?)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/);
      if (clsMatch) {
        pushUnique({
          name: clsMatch[2],
          kind: 'class',
          filePath: relPath,
          line: lineNum,
          signature: trimmed.slice(0, 120),
          exported: Boolean(clsMatch[1]),
        });
        continue;
      }

      // Const arrow function or exported const
      const arrowMatch = trimmed.match(
        /^(export\s+)?const\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s*)?\([^)]*\)\s*(?::[^=]+)?=>/
      );
      if (arrowMatch) {
        const name = arrowMatch[2];
        const kind: BrainSymbol['kind'] =
          /^use[A-Z]/.test(name)
            ? 'hook'
            : /^[A-Z]/.test(name) && (language === 'tsx' || language === 'jsx')
              ? 'component'
              : 'function';
        pushUnique({
          name,
          kind,
          filePath: relPath,
          line: lineNum,
          signature: trimmed.slice(0, 120),
          exported: Boolean(arrowMatch[1]),
        });
        continue;
      }

      // Class methods (public/private/async)
      const methodMatch = trimmed.match(
        /^(?:public|private|protected)\s+(?:async\s+)?([a-zA-Z_$][\w$]*)\s*\(([^)]*)\)/
      );
      if (methodMatch && !['if', 'for', 'while', 'switch', 'catch'].includes(methodMatch[1])) {
        pushUnique({
          name: methodMatch[1],
          kind: 'method',
          filePath: relPath,
          line: lineNum,
          signature: trimmed.slice(0, 120),
          exported: trimmed.startsWith('public'),
        });
      }
    } else if (language === 'python') {
      const pyFn = trimmed.match(/^(?:async\s+)?def\s+([A-Za-z_][\w]*)\s*\(([^)]*)/);
      if (pyFn) {
        pushUnique({
          name: pyFn[1],
          kind: 'function',
          filePath: relPath,
          line: lineNum,
          signature: trimmed.slice(0, 120),
          exported: !pyFn[1].startsWith('_'),
        });
      }
      const pyCls = trimmed.match(/^class\s+([A-Za-z_][\w]*)/);
      if (pyCls) {
        pushUnique({
          name: pyCls[1],
          kind: 'class',
          filePath: relPath,
          line: lineNum,
          signature: trimmed.slice(0, 120),
          exported: true,
        });
      }
    } else if (language === 'rust' || language === 'go') {
      const fnRg = trimmed.match(/^(?:pub\s+)?(?:async\s+)?(?:fn|func)\s+(?:\([^)]+\)\s+)?([A-Za-z_][\w]*)/);
      if (fnRg) {
        pushUnique({
          name: fnRg[1],
          kind: 'function',
          filePath: relPath,
          line: lineNum,
          signature: trimmed.slice(0, 120),
          exported: trimmed.startsWith('pub') || /^[A-Z]/.test(fnRg[1]),
        });
      }
    }
  }

  return symbols;
}

function ensureDopeyesGitignore(workspaceDir: string): boolean {
  try {
    const gitignorePath = path.join(workspaceDir, '.gitignore');
    const gitDir = path.join(workspaceDir, '.git');
    if (!fs.existsSync(gitignorePath) && !fs.existsSync(gitDir)) {
      return false;
    }
    const existing = fs.existsSync(gitignorePath)
      ? fs.readFileSync(gitignorePath, 'utf-8')
      : '';
    if (/^\s*\.dopeyes\/?\s*$/m.test(existing)) {
      return true;
    }
    const prefix = existing && !existing.endsWith('\n') ? '\n' : '';
    const addition = `${prefix}\n# DopEyes local project brain\n.dopeyes/\n`;
    fs.writeFileSync(gitignorePath, existing + addition, 'utf-8');
    return true;
  } catch {
    return false;
  }
}

export class ProjectBrainService {
  private cache = new Map<string, ProjectBrain>();

  private getBrainFilePath(workspaceDir: string): string {
    return path.join(workspaceDir, '.dopeyes', 'brain.json');
  }

  public getBrain(workspaceDir: string): ProjectBrain | null {
    const key = path.resolve(workspaceDir);
    if (this.cache.has(key)) return this.cache.get(key)!;
    const filePath = this.getBrainFilePath(key);
    if (!fs.existsSync(filePath)) return null;
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as ProjectBrain;
      this.cache.set(key, parsed);
      return parsed;
    } catch {
      return null;
    }
  }

  public generateBrain(workspaceDir: string): ProjectBrain {
    const root = path.resolve(workspaceDir);
    const relFiles = walkFiles(root);
    const stack = detectStack(root, relFiles);

    const fileContents = new Map<string, string>();
    const fileNodes: BrainFileNode[] = [];
    let totalLines = 0;

    for (const relPath of relFiles) {
      const fullPath = path.join(root, relPath);
      let content = '';
      try {
        content = fs.readFileSync(fullPath, 'utf-8');
      } catch {
        continue;
      }
      fileContents.set(relPath, content);
      const ext = path.extname(relPath).toLowerCase();
      const language = CODE_EXTENSIONS[ext] || 'text';
      const lines = content.split(/\r?\n/).length;
      totalLines += lines;

      const imports = extractImports(content);
      const symbols = extractSymbols(relPath, content, language);
      const topSymbols = symbols.slice(0, 6).map((s) => s.name);
      const summary = topSymbols.length
        ? `${language} · ${lines} líneas · define: ${topSymbols.join(', ')}`
        : `${language} · ${lines} líneas`;

      fileNodes.push({
        path: relPath,
        language,
        lines,
        sizeBytes: Buffer.byteLength(content, 'utf-8'),
        imports,
        symbols,
        summary,
      });
    }

    // Build global symbol index to map function call threads
    const allSymbols = fileNodes.flatMap((f) => f.symbols);
    const symbolByName = new Map<string, BrainSymbol>();
    for (const s of allSymbols) {
      if (s.name.length >= 3 && !symbolByName.has(s.name)) {
        symbolByName.set(s.name, s);
      }
    }

    // Detect calls between known project symbols inside each symbol's body slice
    for (const fNode of fileNodes) {
      const content = fileContents.get(fNode.path);
      if (!content || fNode.symbols.length === 0) continue;
      const lines = content.split(/\r?\n/);

      for (let idx = 0; idx < fNode.symbols.length; idx++) {
        const sym = fNode.symbols[idx];
        const nextLine = fNode.symbols[idx + 1]?.line ?? Math.min(lines.length, sym.line + 85);
        const body = lines.slice(Math.max(0, sym.line - 1), nextLine).join('\n');

        const callMatches = new Set<string>();
        const identRegex = /\b([A-Za-z_$][\w$]{2,})\s*\(/g;
        let m: RegExpExecArray | null;
        while ((m = identRegex.exec(body)) !== null) {
          const callee = m[1];
          if (callee !== sym.name && symbolByName.has(callee)) {
            callMatches.add(callee);
          }
        }
        // Also detect JSX component invocations <ComponentName
        const jsxRegex = /<([A-Z][\w$]{2,})\b/g;
        while ((m = jsxRegex.exec(body)) !== null) {
          const comp = m[1];
          if (comp !== sym.name && symbolByName.has(comp)) {
            callMatches.add(comp);
          }
        }
        sym.calls = Array.from(callMatches).slice(0, 12);
      }
    }

    // Construct Function Call Threads (Hilos de funciones) starting from entry symbols
    const threads: BrainThread[] = [];
    const entryCandidates = allSymbols
      .filter((s) => s.calls.length > 0 || s.kind === 'ipc' || s.kind === 'route' || s.kind === 'component')
      .sort((a, b) => b.calls.length - a.calls.length)
      .slice(0, 80);

    for (const entry of entryCandidates) {
      const chain: Array<{ symbol: string; filePath: string; line: number }> = [
        { symbol: entry.name, filePath: entry.filePath, line: entry.line },
      ];
      const visited = new Set<string>([entry.name]);
      const queue = [...entry.calls.slice(0, 4)];

      while (queue.length > 0 && chain.length < 7) {
        const nextName = queue.shift()!;
        if (visited.has(nextName)) continue;
        visited.add(nextName);
        const target = symbolByName.get(nextName);
        if (!target) continue;
        chain.push({ symbol: target.name, filePath: target.filePath, line: target.line });
        for (const sub of target.calls.slice(0, 2)) {
          if (!visited.has(sub)) queue.push(sub);
        }
      }

      if (chain.length > 1) {
        threads.push({
          id: crypto.randomUUID(),
          entrySymbol: entry.name,
          entryKind: entry.kind,
          filePath: entry.filePath,
          line: entry.line,
          chain,
        });
      }
    }

    // Redact any accidental inline secrets in symbol signatures before saving
    for (const fNode of fileNodes) {
      for (const s of fNode.symbols) {
        const rep = redactSecrets(s.signature);
        if (rep.count > 0) s.signature = rep.sanitized;
      }
    }

    const brainFilePath = this.getBrainFilePath(root);
    ensureDopeyesGitignore(root);
    const brain: ProjectBrain = {
      id: crypto.randomUUID(),
      workspaceDir: root,
      projectName: path.basename(root),
      generatedAt: new Date().toISOString(),
      stack,
      totalFiles: fileNodes.length,
      totalLines,
      totalSymbols: allSymbols.length,
      files: fileNodes,
      threads,
      brainFilePath,
    };

    fs.mkdirSync(path.dirname(brainFilePath), { recursive: true });
    fs.writeFileSync(brainFilePath, JSON.stringify(brain, null, 2), 'utf-8');
    this.cache.set(root, brain);
    return brain;
  }

  public queryBrain(workspaceDir: string, query: string): BrainQueryResult | null {
    const brain = this.getBrain(workspaceDir);
    if (!brain) return null;

    const tokens = Array.from(
      new Set(
        query
          .toLowerCase()
          .replace(/[^a-z0-9áéíóúñü_./-]+/gi, ' ')
          .split(/\s+/)
          .filter((t) => t.length >= 3)
      )
    );

    const allSymbols = brain.files.flatMap((f) => f.symbols);
    const symbolScore = new Map<BrainSymbol, number>();

    for (const sym of allSymbols) {
      let score = 0;
      const lowerName = sym.name.toLowerCase();
      const lowerPath = sym.filePath.toLowerCase();
      const lowerSig = sym.signature.toLowerCase();
      for (const tok of tokens) {
        if (lowerName === tok) score += 12;
        else if (lowerName.includes(tok)) score += 7;
        if (lowerPath.includes(tok)) score += 4;
        if (lowerSig.includes(tok)) score += 2;
      }
      if (score > 0) symbolScore.set(sym, score);
    }

    // Expand matched symbols through call threads (hilo de funciones)
    const rankedSymbols = Array.from(symbolScore.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([s]) => s);

    const expandedSet = new Map<string, BrainSymbol>();
    const symbolByName = new Map<string, BrainSymbol>();
    for (const s of allSymbols) {
      if (!symbolByName.has(s.name)) symbolByName.set(s.name, s);
    }

    for (const sym of rankedSymbols) {
      expandedSet.set(sym.id, sym);
      for (const callee of sym.calls.slice(0, 3)) {
        const target = symbolByName.get(callee);
        if (target) expandedSet.set(target.id, target);
      }
    }

    const matchedSymbols = Array.from(expandedSet.values()).slice(0, 14);

    // Score files too (in case query mentions file names or stack)
    const fileScore = new Map<string, { score: number; reason: string }>();
    for (const sym of matchedSymbols) {
      const cur = fileScore.get(sym.filePath) ?? { score: 0, reason: '' };
      cur.score += 5;
      cur.reason = cur.reason ? `${cur.reason}, ${sym.name}` : `Símbolos: ${sym.name}`;
      fileScore.set(sym.filePath, cur);
    }

    for (const f of brain.files) {
      let extra = 0;
      const lp = f.path.toLowerCase();
      for (const tok of tokens) {
        if (lp.includes(tok)) extra += 4;
      }
      if (extra > 0) {
        const cur = fileScore.get(f.path) ?? { score: 0, reason: 'Coincidencia por ruta' };
        cur.score += extra;
        fileScore.set(f.path, cur);
      }
    }

    const topFiles = Array.from(fileScore.entries())
      .sort((a, b) => b[1].score - a[1].score)
      .slice(0, 5);

    const relevantFiles = topFiles.map(([relPath, meta]) => {
      let excerpt = '';
      try {
        const full = path.join(brain.workspaceDir, relPath);
        if (!isSensitiveFileName(relPath)) {
          const rawLines = fs.readFileSync(full, 'utf-8').split(/\r?\n/);
          const hitSym = matchedSymbols.find((s) => s.filePath === relPath);
          const start = hitSym ? Math.max(0, hitSym.line - 4) : 0;
          excerpt = redactSecrets(rawLines.slice(start, start + 36).join('\n')).sanitized;
        }
      } catch {
        excerpt = '';
      }
      return { path: relPath, reason: meta.reason, excerpt };
    });

    // Matching function threads
    const matchedThreads = brain.threads
      .filter((t) =>
        t.chain.some((node) => matchedSymbols.some((m) => m.name === node.symbol))
      )
      .slice(0, 6);

    const threadSummary = matchedThreads
      .map(
        (t) =>
          `• ${t.chain.map((c) => `${c.symbol} (${c.filePath}:${c.line})`).join(' → ')}`
      )
      .join('\n');

    const contextLines: string[] = [
      `[CEREBRO DEL PROYECTO: ${brain.projectName}]`,
      `Stack: ${brain.stack.join(', ') || 'General'} | Archivos indexados: ${brain.totalFiles} | Símbolos: ${brain.totalSymbols}`,
    ];

    if (threadSummary) {
      contextLines.push(`\nHilos de funciones relevantes:\n${threadSummary}`);
    }

    if (matchedSymbols.length > 0) {
      contextLines.push(
        `\nFunciones / Símbolos clave:\n` +
          matchedSymbols
            .map((s) => `- [${s.kind}] ${s.name} en ${s.filePath}:${s.line} -> ${s.signature}`)
            .join('\n')
      );
    }

    if (relevantFiles.length > 0) {
      contextLines.push(
        `\nExtractos relevantes:\n` +
          relevantFiles
            .map((rf) => `--- ${rf.path} (${rf.reason}) ---\n${rf.excerpt.slice(0, 1200)}`)
            .join('\n\n')
      );
    } else {
      // Fallback compact project map
      contextLines.push(
        `\nMapa principal de archivos:\n` +
          brain.files
            .slice(0, 20)
            .map((f) => `- ${f.path}: ${f.summary}`)
            .join('\n')
      );
    }

    return {
      query,
      matchedSymbols,
      relevantFiles,
      threadSummary,
      contextText: contextLines.join('\n'),
    };
  }
}
