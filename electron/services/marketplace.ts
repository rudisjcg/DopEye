import type {
  MarketplaceItem,
  MarketplaceSearchResult,
  MarketplaceSource,
} from '@shared/types';

const CURATED_CATALOG: MarketplaceItem[] = [
  // Claude / Anthropic MCP & Skills Ecosystem
  {
    id: 'claude-mcp-context7',
    name: 'Context7 Docs MCP',
    fullName: 'upstash/context7',
    description: 'Inyecta documentación actualizada en tiempo real de cualquier librería directamente en Claude y Codex.',
    source: 'claude',
    kind: 'mcp',
    url: 'https://github.com/upstash/context7',
    stars: 34000,
    license: 'MIT',
    language: 'TypeScript',
    safetyLevel: 'safe',
    safetyNotes: ['Licencia MIT verificada', 'Repositorio oficial de Upstash con alta adopción'],
    installCommands: ['claude mcp add context7 -- npx -y @upstash/context7-mcp@latest'],
    skillInstruction:
      'Antes de escribir código contra librerías modernas, consulta documentación actualizada y APIs vigentes sin inventar métodos obsoletos.',
    tags: ['docs', 'mcp', 'claude', 'typescript', 'react', 'nextjs'],
  },
  {
    id: 'claude-mcp-playwright',
    name: 'Playwright Browser MCP',
    fullName: 'microsoft/playwright-mcp',
    description: 'Automatización de navegador, capturas, pruebas E2E e inspección DOM para agentes Claude y Codex.',
    source: 'claude',
    kind: 'mcp',
    url: 'https://github.com/microsoft/playwright-mcp',
    stars: 28000,
    license: 'Apache-2.0',
    language: 'TypeScript',
    safetyLevel: 'safe',
    safetyNotes: ['Repositorio oficial de Microsoft', 'Licencia Apache-2.0'],
    installCommands: ['claude mcp add playwright -- npx -y @playwright/mcp@latest'],
    skillInstruction:
      'Para validar interfaces web, diseña pruebas E2E verificables con Playwright cubriendo flujos críticos y estados de error.',
    tags: ['browser', 'testing', 'playwright', 'mcp', 'claude', 'e2e'],
  },
  {
    id: 'claude-mcp-github',
    name: 'GitHub Official MCP',
    fullName: 'github/github-mcp-server',
    description: 'Gestiona PRs, issues, code reviews, commits y búsqueda de repositorios desde Claude Code y Codex.',
    source: 'claude',
    kind: 'mcp',
    url: 'https://github.com/github/github-mcp-server',
    stars: 26000,
    license: 'MIT',
    language: 'Go',
    safetyLevel: 'safe',
    safetyNotes: ['Repositorio oficial de GitHub', 'Licencia MIT'],
    installCommands: ['claude mcp add github -- npx -y @modelcontextprotocol/server-github'],
    skillInstruction:
      'Estructura commits, PRs y revisiones de código siguiendo buenas prácticas de GitHub con resúmenes claros de impacto.',
    tags: ['github', 'git', 'pr', 'mcp', 'claude'],
  },
  {
    id: 'claude-skills-anthropic',
    name: 'Anthropic Official Skills Pack',
    fullName: 'anthropics/skills',
    description: 'Colección oficial de Skills de Claude (frontend design, documentos, testing, arquitectura y MCP builder).',
    source: 'claude',
    kind: 'skill',
    url: 'https://github.com/anthropics/skills',
    stars: 32000,
    license: 'Apache-2.0',
    language: 'Markdown',
    safetyLevel: 'safe',
    safetyNotes: ['Repositorio oficial de Anthropic', 'Solo instrucciones y plantillas (sin binarios)'],
    installCommands: [],
    skillInstruction:
      'Aplica estándares de diseño frontend moderno, arquitectura modular y pruebas sistemáticas inspirados en Anthropic Skills.',
    tags: ['skills', 'anthropic', 'claude', 'frontend', 'design', 'mcp'],
  },
  {
    id: 'claude-mcp-supabase',
    name: 'Supabase MCP Server',
    fullName: 'supabase-community/supabase-mcp',
    description: 'Conecta bases de datos Postgres, migraciones, Edge Functions y auth de Supabase con tus agentes.',
    source: 'claude',
    kind: 'mcp',
    url: 'https://github.com/supabase-community/supabase-mcp',
    stars: 9500,
    license: 'Apache-2.0',
    language: 'TypeScript',
    safetyLevel: 'safe',
    safetyNotes: ['Licencia Apache-2.0', 'Comunidad oficial de Supabase'],
    installCommands: ['claude mcp add supabase -- npx -y @supabase/mcp-server-supabase@latest'],
    skillInstruction:
      'Al trabajar con Supabase/Postgres, crea migraciones SQL idempotentes, habilita RLS (Row Level Security) y tipa el esquema.',
    tags: ['supabase', 'postgres', 'database', 'sql', 'mcp', 'claude'],
  },

  // ChatGPT / OpenAI Codex Ecosystem
  {
    id: 'chatgpt-codex-skills',
    name: 'OpenAI Codex Skills & Agents',
    fullName: 'openai/codex',
    description: 'Skills oficiales de ingeniería, refactorización y flujos agénticos compatibles con Codex CLI y ChatGPT.',
    source: 'chatgpt',
    kind: 'skill',
    url: 'https://github.com/openai/codex',
    stars: 45000,
    license: 'Apache-2.0',
    language: 'Rust',
    safetyLevel: 'safe',
    safetyNotes: ['Repositorio oficial de OpenAI', 'Licencia Apache-2.0'],
    installCommands: ['npm install -g @openai/codex'],
    skillInstruction:
      'Ejecuta ingeniería de software pragmática estilo Codex: lee el contexto mínimo, edita con precisión y verifica compilación y tests.',
    tags: ['openai', 'codex', 'chatgpt', 'coding', 'cli', 'agent'],
  },
  {
    id: 'chatgpt-openai-agents',
    name: 'OpenAI Agents SDK Patterns',
    fullName: 'openai/openai-agents-js',
    description: 'Patrones oficiales de handoffs, guardrails y multi-agentes de OpenAI para orquestación robusta.',
    source: 'chatgpt',
    kind: 'plugin',
    url: 'https://github.com/openai/openai-agents-js',
    stars: 14000,
    license: 'MIT',
    language: 'TypeScript',
    safetyLevel: 'safe',
    safetyNotes: ['Repositorio oficial de OpenAI', 'Licencia MIT'],
    installCommands: ['pnpm add @openai/agents'],
    skillInstruction:
      'Diseña flujos multi-agente con handoffs explícitos, esquemas de salida validados y guardrails de entrada/salida.',
    tags: ['agents', 'openai', 'chatgpt', 'orchestration', 'typescript'],
  },
  {
    id: 'chatgpt-mcp-sequential',
    name: 'Sequential Thinking MCP',
    fullName: 'modelcontextprotocol/servers',
    description: 'Razonamiento paso a paso estructurado compatible tanto con ChatGPT/Codex como con Claude.',
    source: 'chatgpt',
    kind: 'mcp',
    url: 'https://github.com/modelcontextprotocol/servers',
    stars: 68000,
    license: 'MIT',
    language: 'TypeScript',
    safetyLevel: 'safe',
    safetyNotes: ['Repositorio oficial Model Context Protocol', 'Licencia MIT'],
    installCommands: ['npx -y @modelcontextprotocol/server-sequential-thinking'],
    skillInstruction:
      'Descompón problemas complejos en pasos verificables, valida hipótesis antes de codificar y revisa casos borde.',
    tags: ['thinking', 'reasoning', 'mcp', 'chatgpt', 'codex', 'claude'],
  },
  {
    id: 'chatgpt-shadcn-ui',
    name: 'shadcn/ui Component Builder',
    fullName: 'shadcn-ui/ui',
    description: 'Skill & CLI para construir interfaces React + Tailwind accesibles y modulares con componentes shadcn/ui.',
    source: 'chatgpt',
    kind: 'plugin',
    url: 'https://github.com/shadcn-ui/ui',
    stars: 96000,
    license: 'MIT',
    language: 'TypeScript',
    safetyLevel: 'safe',
    safetyNotes: ['Alta reputación (+96k stars)', 'Licencia MIT'],
    installCommands: ['npx shadcn@latest init'],
    skillInstruction:
      'Construye componentes React accesibles con Tailwind CSS limpio, variantes consistentes y composición modular estilo shadcn/ui.',
    tags: ['ui', 'react', 'tailwind', 'components', 'frontend', 'chatgpt'],
  },
];

const DANGEROUS_PATTERNS: Array<{ rx: RegExp; reason: string }> = [
  { rx: /curl\s+[^|\n]+\|\s*(?:ba)?sh/i, reason: 'Contiene pipe remoto `curl | sh` (revisar antes de ejecutar)' },
  { rx: /wget\s+[^|\n]+\|\s*(?:ba)?sh/i, reason: 'Contiene pipe remoto `wget | sh`' },
  { rx: /irm\s+[^|\n]+\|\s*iex/i, reason: 'Contiene ejecución remota PowerShell `irm | iex`' },
  { rx: /rm\s+-rf\s+\//i, reason: 'Contiene comando destructivo `rm -rf`' },
  { rx: /base64\s+-d.*\|\s*(?:ba)?sh/i, reason: 'Contiene script ofuscado en base64' },
];

const SAFE_INSTALL_LINE_RX =
  /^(?:npm\s+(?:install|i)\b|pnpm\s+(?:add|install|i)\b|npx\s+|yarn\s+add\b|claude\s+(?:mcp|plugin)\s+|codex\s+|pip\s+install\b|uv\s+(?:pip|tool)\s+install\b|git\s+clone\s+https:\/\/github\.com\/)/i;

function analyzeReadme(readmeText: string, repoMeta?: { stars?: number; license?: string; archived?: boolean }) {
  const safetyNotes: string[] = [];
  let safetyLevel: 'safe' | 'review' | 'caution' = 'safe';

  if (repoMeta?.license) {
    safetyNotes.push(`Licencia open-source: ${repoMeta.license}`);
  } else {
    safetyNotes.push('Sin licencia explícita detectada');
    safetyLevel = 'review';
  }

  if (repoMeta?.archived) {
    safetyNotes.push('Repositorio archivado (sin mantenimiento activo)');
    safetyLevel = 'review';
  }

  if ((repoMeta?.stars ?? 0) >= 500) {
    safetyNotes.push(`Alta validación comunitaria (${repoMeta?.stars?.toLocaleString()} ⭐)`);
  } else if ((repoMeta?.stars ?? 0) < 30) {
    safetyNotes.push('Pocas estrellas en GitHub: revisar código fuente antes de instalar');
    if (safetyLevel === 'safe') safetyLevel = 'review';
  }

  for (const pat of DANGEROUS_PATTERNS) {
    if (pat.rx.test(readmeText)) {
      safetyNotes.push(`⚠ ${pat.reason}`);
      safetyLevel = 'caution';
    }
  }

  // Extract safe install commands from code blocks in README
  const installCommands: string[] = [];
  const codeBlockRx = /```(?:sh|bash|zsh|shell|powershell|ps1|cmd)?\s*([\s\S]*?)```/gi;
  let m: RegExpExecArray | null;
  while ((m = codeBlockRx.exec(readmeText)) !== null) {
    const block = m[1];
    for (const rawLine of block.split(/\r?\n/)) {
      const cleaned = rawLine.trim().replace(/^\$\s+/, '');
      if (!cleaned || cleaned.startsWith('#')) continue;
      if (SAFE_INSTALL_LINE_RX.test(cleaned)) {
        const isDanger = DANGEROUS_PATTERNS.some((p) => p.rx.test(cleaned));
        if (!isDanger && !installCommands.includes(cleaned)) {
          installCommands.push(cleaned);
        }
      }
    }
  }

  // Extract concise clean README excerpt (skip images/badges)
  const plainLines = readmeText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('![') && !l.startsWith('<img') && !l.startsWith('[!['))
    .slice(0, 14)
    .join('\n');

  return {
    installCommands: installCommands.slice(0, 5),
    readmeExcerpt: plainLines.slice(0, 1200),
    safetyLevel,
    safetyNotes,
  };
}

export class MarketplaceService {
  public async search(payload: {
    query: string;
    source: MarketplaceSource | 'all';
  }): Promise<MarketplaceSearchResult> {
    const q = payload.query.trim();
    const ql = q.toLowerCase();
    const source = payload.source;

    // 1. Search curated Claude / ChatGPT catalogs
    const curatedMatches = CURATED_CATALOG.filter((item) => {
      if (source !== 'all' && source !== 'github' && item.source !== source) return false;
      if (!ql) return source !== 'github';
      return (
        item.name.toLowerCase().includes(ql) ||
        item.description.toLowerCase().includes(ql) ||
        item.fullName.toLowerCase().includes(ql) ||
        item.tags.some((t) => t.includes(ql))
      );
    });

    // 2. Query GitHub Top 5 Stars when source === 'github', or as automatic fallback when < 3 matches!
    const shouldSearchGithub =
      source === 'github' || (Boolean(ql) && curatedMatches.length < 3);

    let githubItems: MarketplaceItem[] = [];
    let githubFallbackUsed = false;

    if (shouldSearchGithub) {
      githubFallbackUsed = source !== 'github';
      githubItems = await this.searchGithubTop5(q || 'mcp server ai agent skill');
    }

    const dedup = new Map<string, MarketplaceItem>();
    for (const item of [...curatedMatches, ...githubItems]) {
      if (!dedup.has(item.fullName.toLowerCase())) {
        dedup.set(item.fullName.toLowerCase(), item);
      }
    }

    return {
      query: q,
      source,
      items: Array.from(dedup.values()),
      githubFallbackUsed,
    };
  }

  private async searchGithubTop5(query: string): Promise<MarketplaceItem[]> {
    try {
      const ghQuery = `${query} archived:false`;
      const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(
        ghQuery
      )}&sort=stars&order=desc&per_page=8`;

      const res = await fetch(url, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'DopEyes-Desktop-App',
        },
        signal: AbortSignal.timeout(12000),
      });

      if (!res.ok) return [];
      const json = (await res.json()) as {
        items?: Array<{
          id: number;
          name: string;
          full_name: string;
          description?: string;
          html_url: string;
          stargazers_count: number;
          license?: { spdx_id?: string };
          language?: string;
          pushed_at?: string;
          archived?: boolean;
          topics?: string[];
        }>;
      };

      const top5 = (json.items ?? []).filter((r) => !r.archived).slice(0, 5);
      return top5.map((repo) => {
        const license = repo.license?.spdx_id && repo.license.spdx_id !== 'NOASSERTION'
          ? repo.license.spdx_id
          : undefined;
        const safetyNotes: string[] = [];
        let safetyLevel: 'safe' | 'review' | 'caution' = 'safe';

        if (license) safetyNotes.push(`Licencia ${license}`);
        else {
          safetyNotes.push('Sin licencia explícita');
          safetyLevel = 'review';
        }
        if (repo.stargazers_count >= 500) {
          safetyNotes.push(`Top comunitario (${repo.stargazers_count.toLocaleString()} ⭐)`);
        } else if (repo.stargazers_count < 50) {
          safetyNotes.push('Revisar guía de instalación antes de ejecutar');
          safetyLevel = 'review';
        }

        const isMcp = /mcp|model-context/i.test(`${repo.name} ${repo.description ?? ''} ${(repo.topics ?? []).join(' ')}`);
        return {
          id: `gh-${repo.id}`,
          name: repo.name,
          fullName: repo.full_name,
          description: repo.description || 'Repositorio open-source en GitHub',
          source: 'github',
          kind: isMcp ? 'mcp' : 'plugin',
          url: repo.html_url,
          stars: repo.stargazers_count,
          license,
          language: repo.language,
          updatedAt: repo.pushed_at,
          safetyLevel,
          safetyNotes,
          installCommands: [],
          tags: (repo.topics ?? []).slice(0, 5),
        };
      });
    } catch {
      return [];
    }
  }

  public async inspectGithubRepoInstall(fullName: string): Promise<{
    installCommands: string[];
    skillInstruction: string;
    readmeExcerpt: string;
    safetyLevel: 'safe' | 'review' | 'caution';
    safetyNotes: string[];
  }> {
    const headers = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'DopEyes-Desktop-App',
    };

    let stars = 0;
    let license: string | undefined;
    let archived = false;
    let repoDesc = '';

    try {
      const metaRes = await fetch(`https://api.github.com/repos/${fullName}`, {
        headers,
        signal: AbortSignal.timeout(10000),
      });
      if (metaRes.ok) {
        const meta = (await metaRes.json()) as {
          stargazers_count?: number;
          license?: { spdx_id?: string };
          archived?: boolean;
          description?: string;
        };
        stars = meta.stargazers_count ?? 0;
        license = meta.license?.spdx_id;
        archived = Boolean(meta.archived);
        repoDesc = meta.description ?? '';
      }
    } catch {
      // continue to README fetch
    }

    let readmeText = '';
    try {
      const readmeRes = await fetch(`https://api.github.com/repos/${fullName}/readme`, {
        headers: {
          Accept: 'application/vnd.github.raw+json',
          'User-Agent': 'DopEyes-Desktop-App',
        },
        signal: AbortSignal.timeout(10000),
      });
      if (readmeRes.ok) {
        readmeText = await readmeRes.text();
      }
    } catch {
      readmeText = '';
    }

    // Also check if repo ships a SKILL.md directly
    let skillMd = '';
    try {
      const skillRes = await fetch(`https://api.github.com/repos/${fullName}/contents/SKILL.md`, {
        headers: {
          Accept: 'application/vnd.github.raw+json',
          'User-Agent': 'DopEyes-Desktop-App',
        },
        signal: AbortSignal.timeout(7000),
      });
      if (skillRes.ok) {
        skillMd = (await skillRes.text()).slice(0, 1400);
      }
    } catch {
      // optional
    }

    const analysis = analyzeReadme(readmeText, { stars, license, archived });
    const skillInstruction =
      skillMd ||
      `Usa las convenciones y herramientas de ${fullName}${repoDesc ? `: ${repoDesc}` : ''}. Guía extraída del README:\n${analysis.readmeExcerpt.slice(0, 600)}`;

    return {
      ...analysis,
      skillInstruction,
    };
  }
}
