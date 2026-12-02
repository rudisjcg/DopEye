import path from 'node:path';
import type {
  MarketplaceInstallAction,
  MarketplaceItem,
  MarketplaceLinkAnalysis,
  MarketplaceSearchResult,
  MarketplaceSource,
} from '@shared/types';

const CURATED_CATALOG: MarketplaceItem[] = [
  // Blender MCP Official Ecosystem
  {
    id: 'claude-mcp-blender',
    name: 'Blender MCP (Edición 3D en Vivo)',
    fullName: 'ahujasid/blender-mcp',
    description:
      'Conecta tus agentes IA (Claude, Codex, Antigravity) directamente con Blender mediante túnel MCP + socket local (puerto 9876) para modelar, editar escenas, materiales e iluminación en vivo.',
    source: 'claude',
    kind: 'mcp',
    url: 'https://github.com/ahujasid/blender-mcp',
    stars: 14500,
    license: 'MIT',
    language: 'Python',
    safetyLevel: 'safe',
    safetyNotes: ['Licencia MIT verificada', 'Proyecto líder open-source de Blender MCP (+14k ⭐)'],
    installCommands: ['claude mcp add -s user blender -- uvx blender-mcp', 'uvx blender-mcp'],
    skillInstruction:
      'Cuando edites escenas 3D en Blender, consulta primero `get_scene_info` y ejecuta scripts `bpy` limpios e idempotentes a través del túnel Blender MCP.',
    tags: ['blender', '3d', 'mcp', 'bpy', 'modeling', 'claude', 'codex'],
  },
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
  /^(?:npm\s+(?:install|i)\b|pnpm\s+(?:add|install|i)\b|npx\s+|yarn\s+add\b|claude\s+(?:mcp|plugin)\s+|codex\s+|pip\s+install\b|uvx\s+|uv\s+(?:pip|tool)\s+install\b|git\s+clone\s+https:\/\/github\.com\/)/i;

function normalizeInputUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^(?:www\.)?(?:github\.com|raw\.githubusercontent\.com|npmjs\.com|pypi\.org)\//i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return null;
}

function extractMcpConfigFromText(text: string): {
  serverName: string;
  command: string;
  args: string[];
  envKeys: string[];
} | undefined {
  // 1. Look for JSON code blocks containing "mcpServers"
  const jsonBlocks = text.match(/```(?:json|jsonc)?\s*([\s\S]*?)```/gi) ?? [];
  for (const rawBlock of jsonBlocks) {
    const inner = rawBlock.replace(/^```(?:json|jsonc)?/i, '').replace(/```$/, '').trim();
    if (!inner.includes('mcpServers')) continue;
    try {
      const cleaned = inner.replace(/,\s*([}\]])/g, '$1');
      const parsed = JSON.parse(cleaned) as {
        mcpServers?: Record<
          string,
          { command?: string; args?: unknown[]; env?: Record<string, unknown> }
        >;
      };
      if (parsed.mcpServers && typeof parsed.mcpServers === 'object') {
        const entries = Object.entries(parsed.mcpServers);
        if (entries.length > 0) {
          const [serverName, cfg] = entries[0];
          if (cfg?.command) {
            return {
              serverName,
              command: String(cfg.command),
              args: Array.isArray(cfg.args) ? cfg.args.map(String) : [],
              envKeys: cfg.env && typeof cfg.env === 'object' ? Object.keys(cfg.env) : [],
            };
          }
        }
      }
    } catch {
      // ignore non-strict JSON snippet
    }
  }

  // 2. Fallback: look for `claude mcp add <name> ... -- <cmd> <args...>`
  const claudeAdd = text.match(/claude\s+mcp\s+add(?:\s+-[seH]\s+\S+)*\s+([a-zA-Z0-9_-]+)\s+--\s+([^\r\n]+)/i);
  if (claudeAdd?.[1] && claudeAdd?.[2]) {
    const parts = claudeAdd[2].trim().split(/\s+/);
    if (parts.length > 0) {
      return {
        serverName: claudeAdd[1],
        command: parts[0],
        args: parts.slice(1),
        envKeys: [],
      };
    }
  }

  return undefined;
}

function detectRuntimes(text: string, commands: string[], language?: string): string[] {
  const joined = `${text}\n${commands.join('\n')}\n${language || ''}`;
  const runtimes = new Set<string>();
  if (/\bnpx\b|\bnpm\b|\bpnpm\b|node\.js|typescript|javascript/i.test(joined)) runtimes.add('Node.js / npx');
  if (/\buvx\b|\buv\s+(?:pip|tool|run)/i.test(joined)) runtimes.add('uv / uvx');
  if (/\bpip\s+install\b|pyproject\.toml|python/i.test(joined)) runtimes.add('Python');
  if (/\bbl_info\b|import\s+bpy|blender-mcp|blender/i.test(joined)) runtimes.add('Blender');
  if (/\bdocker\s+run\b/i.test(joined)) runtimes.add('Docker');
  if (/\bgit\s+clone\b/i.test(joined)) runtimes.add('Git');
  return Array.from(runtimes);
}

function detectEnvVars(text: string, mcpEnvKeys: string[] = []): string[] {
  const vars = new Set<string>(mcpEnvKeys);
  const envRx = /\b([A-Z][A-Z0-9_]{2,}(?:API_KEY|TOKEN|SECRET|HOST|PORT|URL|PASSWORD|KEY))\b/g;
  let m: RegExpExecArray | null;
  while ((m = envRx.exec(text)) !== null) {
    if (m[1] && m[1].length <= 42) vars.add(m[1]);
    if (vars.size >= 8) break;
  }
  return Array.from(vars);
}

function buildInstallPlan(params: {
  item: MarketplaceItem;
  detectedKind: MarketplaceLinkAnalysis['detectedKind'];
  detectedMcpConfig?: MarketplaceLinkAnalysis['detectedMcpConfig'];
  installCommands: string[];
  skillInstruction: string;
}): MarketplaceInstallAction[] {
  const actions: MarketplaceInstallAction[] = [];

  // 1. DopEyes Extension Registration
  if (params.detectedKind === 'skill') {
    actions.push({
      id: 'act-dopeyes-skill',
      type: 'dopeyes_skill',
      title: `Instalar Skill "${params.item.name}" en DopEyes`,
      target: 'DopEyes → Skills (Prompt Booster)',
      detail: `Guarda y activa las instrucciones extraídas (${params.skillInstruction.slice(0, 110)}${params.skillInstruction.length > 110 ? '…' : ''}) para inyectarlas en tus agentes.`,
      enabledByDefault: true,
    });
  } else {
    actions.push({
      id: 'act-dopeyes-plugin',
      type: 'dopeyes_plugin',
      title: `Registrar ${params.detectedKind === 'mcp' ? 'Plugin MCP' : params.detectedKind === 'blender_addon' ? 'Addon Blender' : 'Plugin'} "${params.item.name}" en DopEyes`,
      target: 'DopEyes → Plugins & Addons',
      detail: `Registra el manifiesto y prompt hook en DopEyes para que el orquestador y tus agentes conozcan cómo usar ${params.item.fullName}.`,
      enabledByDefault: true,
    });
  }

  // 2. MCP Server registration in Claude / Codex CLI
  if (params.detectedMcpConfig) {
    const { serverName, command, args } = params.detectedMcpConfig;
    const claudeCmd = `claude mcp add -s user ${serverName} -- ${command} ${args.join(' ')}`.trim();
    const codexCmd = `codex mcp add ${serverName} -- ${command} ${args.join(' ')}`.trim();
    actions.push({
      id: 'act-mcp-claude',
      type: 'mcp_server',
      title: `Registrar servidor MCP "${serverName}" en Claude Code CLI`,
      target: 'Claude CLI (~/.claude.json)',
      detail: `Añade el túnel MCP "${serverName}" para que Claude use sus herramientas directamente.`,
      command: claudeCmd,
      enabledByDefault: params.item.safetyLevel !== 'caution',
    });
    actions.push({
      id: 'act-mcp-codex',
      type: 'mcp_server',
      title: `Registrar servidor MCP "${serverName}" en Codex CLI`,
      target: 'Codex CLI (~/.codex/config.toml)',
      detail: `Añade el túnel MCP "${serverName}" para que Codex use sus herramientas directamente.`,
      command: codexCmd,
      enabledByDefault: false,
    });
  }

  // 3. Blender Addon hint
  if (params.detectedKind === 'blender_addon') {
    actions.push({
      id: 'act-blender-addon',
      type: 'blender_addon',
      title: 'Addon de Blender detectado (bl_info / bpy)',
      target: 'Blender → Preferences → Add-ons',
      detail: `Este repositorio incluye un addon de Blender. Puedes clonar o descargar el .py y activar el Túnel Blender MCP en "Conexiones & Auth".`,
      enabledByDefault: false,
    });
  }

  // 4. Safe CLI commands discovered in README / package
  const seenCmds = new Set(actions.map((a) => a.command).filter(Boolean));
  params.installCommands.slice(0, 3).forEach((cmd, idx) => {
    if (seenCmds.has(cmd)) return;
    seenCmds.add(cmd);
    actions.push({
      id: `act-cli-${idx}`,
      type: 'cli_command',
      title: `Ejecutar comando de instalación en Terminal`,
      target: 'Terminal local (PowerShell)',
      detail: `Se ejecutará en tu carpeta de trabajo actual: ${cmd}`,
      command: cmd,
      enabledByDefault: false,
    });
  });

  return actions;
}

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

    // 0. If the user pasted a URL/link in the search box, analyze it directly!
    const detectedUrl = normalizeInputUrl(q);
    if (detectedUrl) {
      const linkAnalysis = await this.analyzeUrl(detectedUrl);
      return {
        query: q,
        source,
        items: [linkAnalysis.item],
        githubFallbackUsed: false,
        linkAnalysis,
      };
    }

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

  public async analyzeUrl(rawUrl: string): Promise<MarketplaceLinkAnalysis> {
    const normalized = normalizeInputUrl(rawUrl);
    if (!normalized) {
      throw new Error('Link inválido. Pega una URL válida (GitHub, npm, PyPI, raw SKILL.md o web).');
    }

    const parsedUrl = new URL(normalized);
    const host = parsedUrl.hostname.toLowerCase().replace(/^www\./, '');
    const pathParts = parsedUrl.pathname.split('/').filter(Boolean);
    const ghHeaders = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'DopEyes-Desktop-App',
    };

    // Case 1: GitHub repository / subfolder / file URL
    if (host === 'github.com' && pathParts.length >= 2) {
      const owner = pathParts[0];
      const repoName = pathParts[1].replace(/\.git$/i, '');
      const fullName = `${owner}/${repoName}`;
      const isFileOrTree = pathParts[2] === 'blob' || pathParts[2] === 'tree';
      const subBranch = isFileOrTree ? pathParts[3] : undefined;
      const subPath = isFileOrTree ? pathParts.slice(4).join('/') : '';

      let stars = 0;
      let license: string | undefined;
      let archived = false;
      let description = '';
      let language: string | undefined;
      let topics: string[] = [];
      let updatedAt: string | undefined;
      let defaultBranch = subBranch || 'main';

      try {
        const metaRes = await fetch(`https://api.github.com/repos/${fullName}`, {
          headers: ghHeaders,
          signal: AbortSignal.timeout(10000),
        });
        if (metaRes.ok) {
          const meta = (await metaRes.json()) as {
            stargazers_count?: number;
            license?: { spdx_id?: string };
            archived?: boolean;
            description?: string;
            language?: string;
            topics?: string[];
            pushed_at?: string;
            default_branch?: string;
          };
          stars = meta.stargazers_count ?? 0;
          license =
            meta.license?.spdx_id && meta.license.spdx_id !== 'NOASSERTION'
              ? meta.license.spdx_id
              : undefined;
          archived = Boolean(meta.archived);
          description = meta.description ?? '';
          language = meta.language ?? undefined;
          topics = Array.isArray(meta.topics) ? meta.topics : [];
          updatedAt = meta.pushed_at;
          if (!subBranch && meta.default_branch) defaultBranch = meta.default_branch;
        }
      } catch {
        // continue with README/raw inspection
      }

      // Inspect root files list (1 lightweight call)
      const filesDetected: string[] = [];
      try {
        const contentsRes = await fetch(`https://api.github.com/repos/${fullName}/contents`, {
          headers: ghHeaders,
          signal: AbortSignal.timeout(8000),
        });
        if (contentsRes.ok) {
          const entries = (await contentsRes.json()) as Array<{ name?: string; type?: string }>;
          if (Array.isArray(entries)) {
            for (const entry of entries) {
              if (entry.name) filesDetected.push(entry.name);
            }
          }
        }
      } catch {
        // optional
      }

      // Fetch README
      let readmeText = '';
      try {
        const readmeRes = await fetch(`https://api.github.com/repos/${fullName}/readme`, {
          headers: { Accept: 'application/vnd.github.raw+json', 'User-Agent': 'DopEyes-Desktop-App' },
          signal: AbortSignal.timeout(10000),
        });
        if (readmeRes.ok) readmeText = await readmeRes.text();
      } catch {
        // optional
      }

      // Fetch target file or SKILL.md if present
      let skillMd = '';
      let targetFileContent = '';
      if (pathParts[2] === 'blob' && subPath) {
        try {
          const rawFileUrl = `https://raw.githubusercontent.com/${fullName}/${defaultBranch}/${subPath}`;
          const fRes = await fetch(rawFileUrl, { signal: AbortSignal.timeout(8000) });
          if (fRes.ok) {
            targetFileContent = (await fRes.text()).slice(0, 12000);
            if (!filesDetected.includes(subPath)) filesDetected.unshift(subPath);
            if (/skill\.md$/i.test(subPath)) skillMd = targetFileContent.slice(0, 1800);
          }
        } catch {
          // optional
        }
      } else if (pathParts[2] === 'tree' && subPath) {
        try {
          const rawSkillUrl = `https://raw.githubusercontent.com/${fullName}/${defaultBranch}/${subPath}/SKILL.md`;
          const sRes = await fetch(rawSkillUrl, { signal: AbortSignal.timeout(7000) });
          if (sRes.ok) {
            skillMd = (await sRes.text()).slice(0, 1800);
            filesDetected.unshift(`${subPath}/SKILL.md`);
          }
        } catch {
          // optional
        }
      }

      if (!skillMd && filesDetected.some((f) => /^skill\.md$/i.test(f))) {
        try {
          const skillRes = await fetch(`https://api.github.com/repos/${fullName}/contents/SKILL.md`, {
            headers: { Accept: 'application/vnd.github.raw+json', 'User-Agent': 'DopEyes-Desktop-App' },
            signal: AbortSignal.timeout(7000),
          });
          if (skillRes.ok) skillMd = (await skillRes.text()).slice(0, 1800);
        } catch {
          // optional
        }
      }

      // Inspect package.json if present for npm package name / MCP SDK
      let pkgName: string | undefined;
      let pkgHasMcp = false;
      if (filesDetected.includes('package.json')) {
        try {
          const pkgRes = await fetch(`https://api.github.com/repos/${fullName}/contents/package.json`, {
            headers: { Accept: 'application/vnd.github.raw+json', 'User-Agent': 'DopEyes-Desktop-App' },
            signal: AbortSignal.timeout(7000),
          });
          if (pkgRes.ok) {
            const pkgRaw = await pkgRes.text();
            const pkg = JSON.parse(pkgRaw) as {
              name?: string;
              dependencies?: Record<string, string>;
              devDependencies?: Record<string, string>;
            };
            pkgName = pkg.name;
            const deps = { ...pkg.dependencies, ...pkg.devDependencies };
            pkgHasMcp = Object.keys(deps).some((k) => /modelcontextprotocol|fastmcp|mcp/i.test(k));
          }
        } catch {
          // ignore
        }
      }

      const combinedText = `${description}\n${readmeText}\n${targetFileContent}`;
      const readmeAnalysis = analyzeReadme(combinedText, { stars, license, archived });
      let detectedMcpConfig = extractMcpConfigFromText(combinedText);

      const isBlenderAddon =
        /bl_info\s*=|blender-mcp|bpy\.types/i.test(combinedText) ||
        filesDetected.some((f) => /addon\.py$/i.test(f));
      const isMcp =
        Boolean(detectedMcpConfig) ||
        pkgHasMcp ||
        /mcp|model-context-protocol|fastmcp/i.test(`${repoName} ${description} ${topics.join(' ')}`);
      const isSkill =
        Boolean(skillMd) ||
        /skill\.md$/i.test(subPath) ||
        topics.some((t) => /claude-skill|agent-skill|skills/i.test(t));

      // Infer MCP config if repo is MCP with npm/uvx package but had no JSON snippet
      if (isMcp && !detectedMcpConfig) {
        const cleanServerName = repoName.toLowerCase().replace(/[^a-z0-9_-]/g, '-');
        if (pkgName) {
          detectedMcpConfig = {
            serverName: cleanServerName,
            command: 'npx',
            args: ['-y', pkgName],
            envKeys: [],
          };
        } else if (filesDetected.includes('pyproject.toml')) {
          detectedMcpConfig = {
            serverName: cleanServerName,
            command: 'uvx',
            args: [repoName],
            envKeys: [],
          };
        }
      }

      const detectedKind: MarketplaceLinkAnalysis['detectedKind'] = isMcp
        ? 'mcp'
        : isSkill
          ? 'skill'
          : isBlenderAddon
            ? 'blender_addon'
            : 'plugin';

      const skillInstruction =
        skillMd ||
        `Usa las capacidades y convenciones de ${fullName}${description ? `: ${description}` : ''}. Guía extraída:\n${readmeAnalysis.readmeExcerpt.slice(0, 650)}`;

      const item: MarketplaceItem = {
        id: `link-gh-${fullName.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
        name: subPath ? `${repoName} (${path.basename(subPath)})` : repoName,
        fullName,
        description: description || `Repositorio GitHub analizado (${fullName})`,
        source: 'github',
        kind: detectedKind === 'skill' ? 'skill' : detectedKind === 'mcp' ? 'mcp' : 'plugin',
        url: normalized,
        stars,
        license,
        language,
        updatedAt,
        safetyLevel: readmeAnalysis.safetyLevel,
        safetyNotes: readmeAnalysis.safetyNotes,
        installCommands: readmeAnalysis.installCommands,
        skillInstruction,
        readmeExcerpt: readmeAnalysis.readmeExcerpt,
        tags: Array.from(
          new Set([
            ...topics.slice(0, 4),
            detectedKind,
            ...(isBlenderAddon ? ['blender'] : []),
          ])
        ).slice(0, 6),
      };

      const whatWillInstall = buildInstallPlan({
        item,
        detectedKind,
        detectedMcpConfig,
        installCommands: readmeAnalysis.installCommands,
        skillInstruction,
      });

      const kindLabel =
        detectedKind === 'mcp'
          ? 'Servidor MCP (herramientas para agentes)'
          : detectedKind === 'skill'
            ? 'Skill / Prompt Booster (SKILL.md)'
            : detectedKind === 'blender_addon'
              ? 'Addon de Blender (Python bpy)'
              : 'Plugin / Librería';

      return {
        url: normalized,
        urlType: isFileOrTree ? 'github_file' : 'github_repo',
        item,
        detectedKind,
        summary: `Detectado: ${kindLabel} desde GitHub (${fullName})${stars ? ` · ${stars.toLocaleString()} ⭐` : ''}${license ? ` · ${license}` : ''}.`,
        whatWillInstall,
        detectedMcpConfig,
        requiredRuntimes: detectRuntimes(combinedText, readmeAnalysis.installCommands, language),
        requiredEnvVars: detectEnvVars(combinedText, detectedMcpConfig?.envKeys),
        filesDetected: filesDetected.slice(0, 12),
        readmeExcerpt: readmeAnalysis.readmeExcerpt,
      };
    }

    // Case 2: npm package URL (https://www.npmjs.com/package/<pkg>)
    if (host === 'npmjs.com' && pathParts[0] === 'package' && pathParts.length >= 2) {
      const pkgName = decodeURIComponent(
        pathParts[1].startsWith('@') && pathParts[2] ? `${pathParts[1]}/${pathParts[2]}` : pathParts[1]
      );
      const res = await fetch(`https://registry.npmjs.org/${encodeURIComponent(pkgName)}`, {
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) {
        throw new Error(`No se encontró el paquete npm "${pkgName}" (${res.status}).`);
      }
      const meta = (await res.json()) as {
        name?: string;
        description?: string;
        license?: string;
        readme?: string;
        keywords?: string[];
        'dist-tags'?: { latest?: string };
      };
      const readmeText = meta.readme || '';
      const readmeAnalysis = analyzeReadme(readmeText, {
        stars: 100,
        license: typeof meta.license === 'string' ? meta.license : undefined,
      });
      const isMcp = /mcp|model-context-protocol/i.test(
        `${pkgName} ${meta.description ?? ''} ${(meta.keywords ?? []).join(' ')}`
      );
      const serverName = pkgName.replace(/^@[^/]+\//, '').replace(/[^a-z0-9_-]/gi, '-').toLowerCase();
      const detectedMcpConfig =
        extractMcpConfigFromText(readmeText) ??
        (isMcp
          ? { serverName, command: 'npx', args: ['-y', pkgName], envKeys: [] }
          : undefined);
      const installCommands = Array.from(
        new Set([
          ...(isMcp ? [`npx -y ${pkgName}`] : [`npm install ${pkgName}`]),
          ...readmeAnalysis.installCommands,
        ])
      ).slice(0, 4);

      const skillInstruction = `Paquete npm ${pkgName}: ${meta.description || 'Herramienta Node.js'}.`;
      const item: MarketplaceItem = {
        id: `link-npm-${pkgName.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
        name: pkgName,
        fullName: `npm:${pkgName}`,
        description: meta.description || `Paquete npm ${pkgName}`,
        source: 'claude',
        kind: isMcp ? 'mcp' : 'plugin',
        url: normalized,
        stars: 0,
        license: typeof meta.license === 'string' ? meta.license : undefined,
        language: 'JavaScript / TypeScript',
        safetyLevel: readmeAnalysis.safetyLevel,
        safetyNotes: [
          `Versión npm: ${meta['dist-tags']?.latest || 'latest'}`,
          ...readmeAnalysis.safetyNotes,
        ],
        installCommands,
        skillInstruction,
        readmeExcerpt: readmeAnalysis.readmeExcerpt,
        tags: (meta.keywords ?? []).slice(0, 5),
      };

      return {
        url: normalized,
        urlType: 'npm_package',
        item,
        detectedKind: isMcp ? 'mcp' : 'plugin',
        summary: `Paquete npm "${pkgName}" (${meta['dist-tags']?.latest || 'latest'}) · ${isMcp ? 'Servidor MCP' : 'Paquete / Plugin Node.js'}.`,
        whatWillInstall: buildInstallPlan({
          item,
          detectedKind: isMcp ? 'mcp' : 'plugin',
          detectedMcpConfig,
          installCommands,
          skillInstruction,
        }),
        detectedMcpConfig,
        requiredRuntimes: detectRuntimes(readmeText, installCommands, 'Node.js'),
        requiredEnvVars: detectEnvVars(readmeText, detectedMcpConfig?.envKeys),
        filesDetected: ['package.json (npm registry)'],
        readmeExcerpt: readmeAnalysis.readmeExcerpt,
      };
    }

    // Case 3: PyPI package URL (https://pypi.org/project/<pkg>/)
    if (host === 'pypi.org' && pathParts[0] === 'project' && pathParts[1]) {
      const pkgName = decodeURIComponent(pathParts[1]);
      const res = await fetch(`https://pypi.org/pypi/${encodeURIComponent(pkgName)}/json`, {
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) {
        throw new Error(`No se encontró el paquete PyPI "${pkgName}" (${res.status}).`);
      }
      const json = (await res.json()) as {
        info?: {
          name?: string;
          version?: string;
          summary?: string;
          license?: string;
          description?: string;
          keywords?: string;
        };
      };
      const info = json.info ?? {};
      const readmeText = info.description || '';
      const readmeAnalysis = analyzeReadme(readmeText, {
        stars: 100,
        license: info.license && info.license.length < 40 ? info.license : undefined,
      });
      const isMcp = /mcp|fastmcp|model-context/i.test(
        `${pkgName} ${info.summary ?? ''} ${info.keywords ?? ''}`
      );
      const serverName = pkgName.replace(/[^a-z0-9_-]/gi, '-').toLowerCase();
      const detectedMcpConfig =
        extractMcpConfigFromText(readmeText) ??
        (isMcp ? { serverName, command: 'uvx', args: [pkgName], envKeys: [] } : undefined);
      const installCommands = Array.from(
        new Set([
          ...(isMcp ? [`uvx ${pkgName}`] : [`pip install ${pkgName}`]),
          ...readmeAnalysis.installCommands,
        ])
      ).slice(0, 4);

      const skillInstruction = `Paquete Python ${pkgName}: ${info.summary || 'Herramienta Python'}.`;
      const item: MarketplaceItem = {
        id: `link-pypi-${pkgName.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
        name: info.name || pkgName,
        fullName: `pypi:${pkgName}`,
        description: info.summary || `Paquete Python ${pkgName}`,
        source: 'claude',
        kind: isMcp ? 'mcp' : 'plugin',
        url: normalized,
        stars: 0,
        license: info.license && info.license.length < 40 ? info.license : undefined,
        language: 'Python',
        safetyLevel: readmeAnalysis.safetyLevel,
        safetyNotes: [`Versión PyPI: ${info.version || 'latest'}`, ...readmeAnalysis.safetyNotes],
        installCommands,
        skillInstruction,
        readmeExcerpt: readmeAnalysis.readmeExcerpt,
        tags: ['python', ...(isMcp ? ['mcp', 'uvx'] : ['pip'])],
      };

      return {
        url: normalized,
        urlType: 'pypi_package',
        item,
        detectedKind: isMcp ? 'mcp' : 'plugin',
        summary: `Paquete PyPI "${info.name || pkgName}" (v${info.version || '?'}) · ${isMcp ? 'Servidor MCP Python (uvx)' : 'Paquete Python'}.`,
        whatWillInstall: buildInstallPlan({
          item,
          detectedKind: isMcp ? 'mcp' : 'plugin',
          detectedMcpConfig,
          installCommands,
          skillInstruction,
        }),
        detectedMcpConfig,
        requiredRuntimes: detectRuntimes(readmeText, installCommands, 'Python'),
        requiredEnvVars: detectEnvVars(readmeText, detectedMcpConfig?.envKeys),
        filesDetected: ['PyPI metadata'],
        readmeExcerpt: readmeAnalysis.readmeExcerpt,
      };
    }

    // Case 4: Direct raw file or generic documentation webpage
    const res = await fetch(normalized, {
      headers: { 'User-Agent': 'DopEyes-Desktop-App' },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      throw new Error(`No se pudo descargar el enlace (HTTP ${res.status}).`);
    }
    const contentType = res.headers.get('content-type') || '';
    const rawBody = (await res.text()).slice(0, 60000);
    const isHtml = /text\/html/i.test(contentType) || /^\s*<!doctype html|<html/i.test(rawBody);
    const fileName = pathParts[pathParts.length - 1] || host;

    let title = fileName;
    let description = '';
    let textForAnalysis = rawBody;

    if (isHtml) {
      const titleMatch = rawBody.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const descMatch = rawBody.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i);
      if (titleMatch?.[1]) title = titleMatch[1].replace(/\s+/g, ' ').trim();
      if (descMatch?.[1]) description = descMatch[1].trim();
      textForAnalysis = rawBody
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, '\n');
    } else if (/\.json$/i.test(fileName) || /application\/json/i.test(contentType)) {
      try {
        const parsed = JSON.parse(rawBody) as { name?: string; description?: string };
        if (parsed.name) title = parsed.name;
        if (parsed.description) description = parsed.description;
      } catch {
        // ignore
      }
    }

    const analysis = analyzeReadme(textForAnalysis, { stars: 50 });
    const detectedMcpConfig = extractMcpConfigFromText(rawBody);
    const isBlenderAddon = /bl_info\s*=|import\s+bpy/i.test(rawBody);
    const isSkillFile = !isHtml && (/\.md$/i.test(fileName) || /^---[\s\S]+name:/m.test(rawBody));
    const detectedKind: MarketplaceLinkAnalysis['detectedKind'] = detectedMcpConfig
      ? 'mcp'
      : isBlenderAddon
        ? 'blender_addon'
        : isSkillFile
          ? 'skill'
          : 'plugin';

    const skillInstruction = isSkillFile
      ? rawBody.slice(0, 1800)
      : `Recurso analizado desde ${normalized}${description ? `: ${description}` : ''}.\n${analysis.readmeExcerpt.slice(0, 600)}`;

    const item: MarketplaceItem = {
      id: `link-web-${Buffer.from(normalized).toString('base64url').slice(0, 14)}`,
      name: title.slice(0, 64),
      fullName: `${host}/${pathParts.slice(0, 2).join('/')}`,
      description: description || `Recurso externo analizado desde ${host}`,
      source: 'github',
      kind: detectedKind === 'skill' ? 'skill' : detectedKind === 'mcp' ? 'mcp' : 'plugin',
      url: normalized,
      stars: 0,
      safetyLevel: analysis.safetyLevel === 'safe' ? 'review' : analysis.safetyLevel,
      safetyNotes: [
        `Origen externo: ${host}`,
        ...analysis.safetyNotes.filter((n) => !/Pocas estrellas/i.test(n)),
      ],
      installCommands: analysis.installCommands,
      skillInstruction,
      readmeExcerpt: analysis.readmeExcerpt,
      tags: [detectedKind, host.split('.')[0]],
    };

    return {
      url: normalized,
      urlType: isHtml ? 'webpage' : 'raw_file',
      item,
      detectedKind,
      summary: `Recurso analizado desde ${host} (${detectedKind.toUpperCase()}). Revisa los elementos que se instalarán antes de confirmar.`,
      whatWillInstall: buildInstallPlan({
        item,
        detectedKind,
        detectedMcpConfig,
        installCommands: analysis.installCommands,
        skillInstruction,
      }),
      detectedMcpConfig,
      requiredRuntimes: detectRuntimes(textForAnalysis, analysis.installCommands),
      requiredEnvVars: detectEnvVars(textForAnalysis, detectedMcpConfig?.envKeys),
      filesDetected: [fileName],
      readmeExcerpt: analysis.readmeExcerpt,
    };
  }
}
