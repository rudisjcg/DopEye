import { app } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AddonPlugin,
  ExtensionsState,
  RestrictionRule,
  SkillItem,
  SubAgentTemplate,
} from '@shared/types';
import { readEncryptedJson, writeEncryptedJson } from '../security/vault';

const DEFAULT_SKILLS: SkillItem[] = [
  {
    id: 'skill-clean-arch',
    name: 'Arquitecto Clean Code',
    description: 'Estructura modular, tipado estricto, cero código duplicado y separación de responsabilidades.',
    category: 'architecture',
    instruction:
      'Aplica arquitectura limpia y modular: funciones pequeñas con responsabilidad única, tipado estricto TypeScript sin `any`, manejo explícito de errores y nombres descriptivos.',
    enabled: true,
    builtIn: true,
  },
  {
    id: 'skill-gen-ui',
    name: 'UI Generativa Interactiva',
    description: 'Genera interfaces HTML/Tailwind/JS autocontenidas listas para previsualizarse en vivo.',
    category: 'ui',
    instruction:
      'Cuando diseñes o prototipes una UI, entrega un bloque ```html completo y autocontenido (con Tailwind CDN o CSS moderno embebido y micro-interacciones JS) con estética oscura moderna, responsive y lista para renderizarse en vivo en DopEyes.',
    enabled: false,
    builtIn: true,
  },
  {
    id: 'skill-surgical-diff',
    name: 'Refactor Quirúrgico',
    description: 'Minimiza el alcance de cambios y preserva compatibilidad con el resto del proyecto.',
    category: 'code',
    instruction:
      'Haz cambios mínimos y precisos (estilo patch quirúrgico). No reescribas módulos no relacionados ni rompas interfaces existentes. Explica brevemente qué archivos y funciones modificas.',
    enabled: true,
    builtIn: true,
  },
  {
    id: 'skill-security-audit',
    name: 'Auditor de Seguridad',
    description: 'Revisa inyecciones, manejo de secretos, permisos IPC y validación de entradas.',
    category: 'security',
    instruction:
      'Verifica seguridad en cada salida: sanitiza entradas, nunca expongas secretos o API keys en logs/UI, valida rutas contra path traversal y respeta el principio de mínimo privilegio.',
    enabled: false,
    builtIn: true,
  },
  {
    id: 'skill-gamedev-multimedia',
    name: 'Pipeline GameDev 3D + Audio',
    description: 'Optimiza prompts para activos 3D en Tripo y diálogos/SFX listos para ElevenLabs.',
    category: 'creative',
    instruction:
      'Al coordinar assets multimedia: redacta prompts de Tripo3D en inglés conciso especificando estilo, materiales PBR y topología limpia; redacta textos de ElevenLabs listos para locución directa sin acotaciones.',
    enabled: false,
    builtIn: true,
  },
  {
    id: 'skill-tests-docs',
    name: 'Tests & Documentación',
    description: 'Incluye casos borde, pruebas unitarias y ejemplos claros de uso.',
    category: 'code',
    instruction:
      'Incluye cobertura de casos borde y propone pruebas verificables claras junto con documentación concisa de la API pública.',
    enabled: false,
    builtIn: true,
  },
];

const DEFAULT_PLUGINS: AddonPlugin[] = [
  {
    id: 'plugin-brain-context',
    name: 'Project Brain Context Injector',
    version: '1.0.0',
    description: 'Inyecta automáticamente hilos de funciones y símbolos relevantes del Cerebro del Proyecto.',
    kind: 'plugin',
    enabled: true,
    builtIn: true,
    capabilities: ['brain-retrieval', 'symbol-threading'],
  },
  {
    id: 'plugin-codesampler-watcher',
    name: 'CodeSampler Diff Tracker',
    version: '1.0.0',
    description: 'Captura cambios de código en el workspace vía Git o snapshot local tras cada ejecución.',
    kind: 'addon',
    enabled: true,
    builtIn: true,
    capabilities: ['git-diff', 'snapshot-baseline'],
  },
  {
    id: 'plugin-genui-extractor',
    name: 'Generative UI Live Sandbox',
    version: '1.0.0',
    description: 'Detecta automáticamente salidas HTML/SVG de cualquier IA y las envía al lienzo interactivo.',
    kind: 'addon',
    enabled: true,
    builtIn: true,
    capabilities: ['html-sandbox', 'live-preview'],
  },
  {
    id: 'plugin-spanish-clarity',
    name: 'Respuestas Directas en Español',
    version: '1.0.0',
    description: 'Hook opcional para respuestas en español (desactivado por defecto para ahorrar tokens en inglés).',
    kind: 'plugin',
    enabled: false,
    builtIn: true,
    promptHook: 'Responde explicaciones y resúmenes en español claro y conciso (manteniendo identificadores de código y prompts 3D de Tripo en inglés cuando corresponda).',
    capabilities: ['prompt-hook'],
  },
];

const DEFAULT_RESTRICTIONS: RestrictionRule[] = [
  {
    id: 'rule-stay-in-workspace',
    name: 'Confinar al Workspace',
    description: 'Impide que los agentes editen o eliminen archivos fuera de la carpeta activa del proyecto.',
    severity: 'hard',
    enabled: true,
    builtIn: true,
    rulePrompt: 'RESTRICCIÓN ESTRICTA: Nunca leas, modifiques ni elimines archivos fuera del directorio de trabajo actual del proyecto.',
  },
  {
    id: 'rule-no-destructive-shell',
    name: 'Bloquear Comandos Destructivos',
    description: 'Prohíbe borrados masivos, git reset --hard, force push o cambios al sistema.',
    severity: 'hard',
    enabled: true,
    builtIn: true,
    blockShellCommands: true,
    rulePrompt: 'RESTRICCIÓN ESTRICTA: No ejecutes comandos destructivos (`rm -rf`, `git reset --hard`, `git push --force`, formateos o cambios globales del SO).',
  },
  {
    id: 'rule-readonly-mode',
    name: 'Modo Solo Lectura (Análisis Seguro)',
    description: 'Los agentes pueden analizar el proyecto pero no escribir archivos en disco.',
    severity: 'hard',
    enabled: false,
    builtIn: true,
    readOnlyWorkspace: true,
    rulePrompt: 'MODO SOLO LECTURA ACTIVO: No escribas ni modifiques archivos en el disco; limita tu salida a análisis, planes y fragmentos de código propuestos.',
  },
  {
    id: 'rule-max-steps',
    name: 'Límite de Subtareas (Máx. 6 pasos)',
    description: 'Evita planes sobredimensionados y controla el consumo de tus suscripciones.',
    severity: 'warn',
    enabled: true,
    builtIn: true,
    maxSteps: 6,
    rulePrompt: 'Mantén los planes y delegaciones enfocados y eficientes (máximo 6 pasos concretos por misión).',
  },
];

const DEFAULT_SUBAGENTS: SubAgentTemplate[] = [
  {
    id: 'sub-architect',
    name: 'Arquitecto Principal',
    role: 'Diseño de sistemas & revisión',
    provider: 'claude',
    model: 'claude-opus-5-5',
    skillIds: ['skill-clean-arch', 'skill-security-audit'],
    systemPrompt: 'Eres un Arquitecto Principal senior. Diseñas soluciones limpias, evalúas trade-offs y guías la estructura del proyecto usando el Cerebro del Proyecto.',
    useBrain: true,
    builtIn: true,
  },
  {
    id: 'sub-ui-gen',
    name: 'Diseñador UI Generativa',
    role: 'Prototipos interactivos HTML/React',
    provider: 'antigravity',
    model: 'gemini-4-neon',
    skillIds: ['skill-gen-ui'],
    systemPrompt: 'Eres un especialista en interfaces modernas, animaciones fluidas y UI Generativa. Siempre entregas interfaces visualmente impactantes, interactivas y limpias.',
    useBrain: true,
    builtIn: true,
  },
  {
    id: 'sub-coder',
    name: 'Ingeniero de Código & Tests',
    role: 'Implementación y refactor',
    provider: 'codex',
    model: 'gpt-6.2-sol',
    skillIds: ['skill-surgical-diff', 'skill-tests-docs'],
    systemPrompt: 'Eres un ingeniero de software pragmático enfocado en código listo para producción, refactors precisos y tests confiables.',
    useBrain: true,
    builtIn: true,
  },
  {
    id: 'sub-3d',
    name: 'Artista 3D (Tripo)',
    role: 'Generación de modelos .glb',
    provider: 'tripo',
    model: 'v3.1-20260211',
    skillIds: ['skill-gamedev-multimedia'],
    systemPrompt: 'Genera activos 3D limpios y detallados.',
    useBrain: false,
    builtIn: true,
  },
  {
    id: 'sub-audio',
    name: 'Director de Voz & SFX',
    role: 'Locución y diseño sonoro',
    provider: 'elevenlabs',
    model: 'eleven_v3',
    skillIds: ['skill-gamedev-multimedia'],
    systemPrompt: 'Genera audio limpio de alta calidad.',
    useBrain: false,
    builtIn: true,
  },
  {
    id: 'sub-blender-mcp',
    name: 'Artista Blender MCP',
    role: 'Edición 3D en vivo en Blender',
    provider: 'claude',
    model: 'claude-sonnet-5-5',
    skillIds: ['skill-gamedev-multimedia'],
    systemPrompt:
      'Eres un artista técnico y modelador experto en Blender (bpy). Cuando el túnel Blender MCP esté activo, usa las herramientas MCP de Blender para inspeccionar la escena y ejecutar cambios en vivo (o emite bloques ```blender-python con código bpy limpio y seguro).',
    useBrain: false,
    builtIn: true,
  },
];

interface PersistedExtensions {
  skills: SkillItem[];
  plugins: AddonPlugin[];
  restrictions: RestrictionRule[];
  subAgents: SubAgentTemplate[];
}

export class ExtensionsService {
  private filePath: string;
  private legacyFilePath: string;
  private pluginsDir: string;
  private state: PersistedExtensions;

  constructor() {
    const userData = app.getPath('userData');
    fs.mkdirSync(userData, { recursive: true });
    this.filePath = path.join(userData, 'extensions.enc.json');
    this.legacyFilePath = path.join(userData, 'extensions.json');
    this.pluginsDir = path.join(userData, 'plugins');
    fs.mkdirSync(this.pluginsDir, { recursive: true });
    this.state = this.load();
  }

  private load(): PersistedExtensions {
    try {
      const { data: parsed, migrated } = readEncryptedJson<Partial<PersistedExtensions>>(
        this.filePath,
        this.legacyFilePath
      );
      if (!parsed) {
        return {
          skills: structuredClone(DEFAULT_SKILLS),
          plugins: structuredClone(DEFAULT_PLUGINS),
          restrictions: structuredClone(DEFAULT_RESTRICTIONS),
          subAgents: structuredClone(DEFAULT_SUBAGENTS),
        };
      }
      const loaded: PersistedExtensions = {
        skills: Array.isArray(parsed.skills) && parsed.skills.length ? parsed.skills : structuredClone(DEFAULT_SKILLS),
        plugins: Array.isArray(parsed.plugins) && parsed.plugins.length ? parsed.plugins : structuredClone(DEFAULT_PLUGINS),
        restrictions:
          Array.isArray(parsed.restrictions) && parsed.restrictions.length
            ? parsed.restrictions
            : structuredClone(DEFAULT_RESTRICTIONS),
        subAgents:
          Array.isArray(parsed.subAgents) && parsed.subAgents.length
            ? parsed.subAgents
            : structuredClone(DEFAULT_SUBAGENTS),
      };
      if (migrated) {
        writeEncryptedJson(this.filePath, loaded, this.legacyFilePath);
      }
      return loaded;
    } catch {
      return {
        skills: structuredClone(DEFAULT_SKILLS),
        plugins: structuredClone(DEFAULT_PLUGINS),
        restrictions: structuredClone(DEFAULT_RESTRICTIONS),
        subAgents: structuredClone(DEFAULT_SUBAGENTS),
      };
    }
  }

  private save(): void {
    writeEncryptedJson(this.filePath, this.state, this.legacyFilePath);
  }

  private syncExternalPlugins(): void {
    try {
      const files = fs.readdirSync(this.pluginsDir).filter((f) => f.endsWith('.json'));
      for (const f of files) {
        const full = path.join(this.pluginsDir, f);
        try {
          const manifest = JSON.parse(fs.readFileSync(full, 'utf-8')) as Partial<AddonPlugin>;
          const id = manifest.id || `ext-${path.basename(f, '.json')}`;
          if (!this.state.plugins.some((p) => p.id === id)) {
            this.state.plugins.push({
              id,
              name: manifest.name || id,
              version: manifest.version || '1.0.0',
              description: manifest.description || 'Plugin local cargado desde plugins/',
              kind: manifest.kind === 'addon' ? 'addon' : 'plugin',
              enabled: manifest.enabled ?? true,
              promptHook: manifest.promptHook,
              capabilities: Array.isArray(manifest.capabilities) ? manifest.capabilities : ['custom'],
              manifestPath: full,
            });
          }
        } catch {
          // ignore invalid json
        }
      }
    } catch {
      // ignore
    }
  }

  public getState(): ExtensionsState {
    this.syncExternalPlugins();
    return {
      skills: this.state.skills,
      plugins: this.state.plugins,
      restrictions: this.state.restrictions,
      subAgents: this.state.subAgents,
      pluginsDir: this.pluginsDir,
    };
  }

  public saveSkill(item: SkillItem): ExtensionsState {
    const id = item.id || `skill-${crypto.randomUUID().slice(0, 8)}`;
    const next = { ...item, id };
    const idx = this.state.skills.findIndex((s) => s.id === id);
    if (idx >= 0) this.state.skills[idx] = next;
    else this.state.skills.unshift(next);
    this.save();
    return this.getState();
  }

  public deleteSkill(id: string): ExtensionsState {
    this.state.skills = this.state.skills.filter((s) => s.id !== id);
    this.save();
    return this.getState();
  }

  public savePlugin(item: AddonPlugin): ExtensionsState {
    const id = item.id || `plugin-${crypto.randomUUID().slice(0, 8)}`;
    const next = { ...item, id };
    const idx = this.state.plugins.findIndex((p) => p.id === id);
    if (idx >= 0) this.state.plugins[idx] = next;
    else this.state.plugins.unshift(next);
    this.save();
    return this.getState();
  }

  public deletePlugin(id: string): ExtensionsState {
    this.state.plugins = this.state.plugins.filter((p) => p.id !== id);
    this.save();
    return this.getState();
  }

  public importPluginFile(srcPath: string): ExtensionsState {
    const raw = fs.readFileSync(srcPath, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<AddonPlugin>;
    const id = parsed.id || `plugin-${crypto.randomUUID().slice(0, 8)}`;
    const destPath = path.join(this.pluginsDir, `${id}.json`);
    fs.writeFileSync(destPath, raw, 'utf-8');
    return this.savePlugin({
      id,
      name: parsed.name || path.basename(srcPath, '.json'),
      version: parsed.version || '1.0.0',
      description: parsed.description || 'Plugin importado localmente',
      kind: parsed.kind === 'addon' ? 'addon' : 'plugin',
      enabled: true,
      promptHook: parsed.promptHook,
      capabilities: Array.isArray(parsed.capabilities) ? parsed.capabilities : ['custom'],
      manifestPath: destPath,
    });
  }

  public saveRestriction(rule: RestrictionRule): ExtensionsState {
    const id = rule.id || `rule-${crypto.randomUUID().slice(0, 8)}`;
    const next = { ...rule, id };
    const idx = this.state.restrictions.findIndex((r) => r.id === id);
    if (idx >= 0) this.state.restrictions[idx] = next;
    else this.state.restrictions.unshift(next);
    this.save();
    return this.getState();
  }

  public deleteRestriction(id: string): ExtensionsState {
    this.state.restrictions = this.state.restrictions.filter((r) => r.id !== id);
    this.save();
    return this.getState();
  }

  public saveSubAgent(agent: SubAgentTemplate): ExtensionsState {
    const id = agent.id || `sub-${crypto.randomUUID().slice(0, 8)}`;
    const next = { ...agent, id };
    const idx = this.state.subAgents.findIndex((a) => a.id === id);
    if (idx >= 0) this.state.subAgents[idx] = next;
    else this.state.subAgents.unshift(next);
    this.save();
    return this.getState();
  }

  public deleteSubAgent(id: string): ExtensionsState {
    this.state.subAgents = this.state.subAgents.filter((a) => a.id !== id);
    this.save();
    return this.getState();
  }

  public getSubAgent(id: string): SubAgentTemplate | undefined {
    return this.state.subAgents.find((a) => a.id === id);
  }

  public isReadOnlyActive(): boolean {
    return this.state.restrictions.some((r) => r.enabled && r.readOnlyWorkspace);
  }

  public isPluginEnabled(id: string): boolean {
    return this.state.plugins.some((p) => p.id === id && p.enabled);
  }

  public composeSystemPrompt(options: {
    baseSystemPrompt?: string;
    skillIds?: string[];
    brainContext?: string;
    generativeUi?: boolean;
  }): string {
    const sections: string[] = [];

    if (options.baseSystemPrompt?.trim()) {
      sections.push(options.baseSystemPrompt.trim());
    }

    // Active skills (either explicitly passed or globally enabled)
    const activeSkills =
      options.skillIds && options.skillIds.length > 0
        ? this.state.skills.filter((s) => options.skillIds!.includes(s.id))
        : this.state.skills.filter((s) => s.enabled);

    if (activeSkills.length > 0) {
      sections.push(
        `[SKILLS ACTIVAS]\n` +
          activeSkills.map((s) => `- ${s.name}: ${s.instruction}`).join('\n')
      );
    }

    // Enabled plugin prompt hooks
    const hooks = this.state.plugins
      .filter((p) => p.enabled && p.promptHook)
      .map((p) => `- (${p.name}): ${p.promptHook}`);
    if (hooks.length > 0) {
      sections.push(`[PLUGINS & ADDONS ACTIVOS]\n${hooks.join('\n')}`);
    }

    // Generative UI mode instructions
    if (options.generativeUi) {
      sections.push(
        `[MODO UI GENERATIVA]\nResponde con un documento HTML5 completo dentro de un bloque \`\`\`html ... \`\`\` listo para renderizar en vivo en un iframe sandbox. Usa Tailwind CSS CDN (<script src="https://cdn.tailwindcss.com"></script>), tema oscuro elegante, animaciones fluidas e interactividad real en JavaScript (botones, filtros, estados, gráficas SVG o controles funcionales). No uses APIs externas con clave.`
      );
    }

    // Active restrictions
    const activeRules = this.state.restrictions.filter((r) => r.enabled);
    if (activeRules.length > 0) {
      sections.push(
        `[RESTRICCIONES Y GUARDRAILS OBLIGATORIOS]\n` +
          activeRules.map((r) => `- [${r.severity.toUpperCase()}] ${r.name}: ${r.rulePrompt}`).join('\n')
      );
    }

    // Project Brain context
    if (options.brainContext?.trim()) {
      sections.push(options.brainContext.trim());
    }

    return sections.join('\n\n');
  }
}
