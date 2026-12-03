import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Command,
  Cpu,
  FileWarning,
  Globe,
  Languages,
  RefreshCw,
  Search,
  Server,
  Sparkles,
  Terminal,
  Zap,
} from 'lucide-react';
import type { AppSettings, ModuleId, ProviderConfig, ProviderId, ProviderStatus } from '@shared/types';
import { PROVIDER_ORDER, PROVIDERS_META } from '@shared/providers-meta';
import { tr } from '../i18n/translations';

export interface CommandPaletteAction {
  id: string;
  label: string;
  hint?: string;
  category: string;
  icon: React.ReactNode;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  configs: Record<ProviderId, ProviderConfig>;
  statuses: Record<ProviderId, ProviderStatus>;
  onSelectModule: (mod: ModuleId) => void;
  onJumpToProvider: (id: ProviderId) => void;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  onSyncProviderModels: (id: ProviderId) => Promise<void>;
  onDetectLocalModels: () => Promise<void>;
  onOpenLogsFolder: () => Promise<void>;
  onCopyErrorReport: () => Promise<void>;
  onToggleTerminal: () => void;
}

export function CommandPalette({
  open,
  onClose,
  settings,
  configs,
  statuses,
  onSelectModule,
  onJumpToProvider,
  onUpdateSettings,
  onSyncProviderModels,
  onDetectLocalModels,
  onOpenLogsFolder,
  onCopyErrorReport,
  onToggleTerminal,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const lang = settings.uiLanguage;

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const actions = useMemo<CommandPaletteAction[]>(() => {
    const list: CommandPaletteAction[] = [
      {
        id: 'toggle-lang',
        category: tr(lang, 'Ajustes & Tokens', 'Settings & Tokens'),
        label: tr(
          lang,
          `Cambiar idioma de interfaz a ${lang === 'es' ? 'English' : 'Español'}`,
          `Switch UI language to ${lang === 'en' ? 'Español' : 'English'}`
        ),
        hint: 'UI EN/ES',
        icon: <Languages className="w-4 h-4 text-sky-400" />,
        run: () => void onUpdateSettings({ uiLanguage: lang === 'es' ? 'en' : 'es' }),
      },
      {
        id: 'toggle-en-llm',
        category: tr(lang, 'Ajustes & Tokens', 'Settings & Tokens'),
        label: tr(
          lang,
          `Razonamiento/Respuestas en Inglés: ${settings.forceEnglishLlm ? 'ON → OFF' : 'OFF → ON'}`,
          `Always Reason & Reply in English: ${settings.forceEnglishLlm ? 'ON → OFF' : 'OFF → ON'}`
        ),
        hint: '-30% tokens',
        icon: <Zap className="w-4 h-4 text-emerald-400" />,
        run: () => void onUpdateSettings({ forceEnglishLlm: !settings.forceEnglishLlm }),
      },
      {
        id: 'toggle-token-saver',
        category: tr(lang, 'Ajustes & Tokens', 'Settings & Tokens'),
        label: tr(
          lang,
          `Modo Ahorro de Tokens: ${settings.tokenSaverMode ? 'ON → OFF' : 'OFF → ON'}`,
          `Token Saver Mode: ${settings.tokenSaverMode ? 'ON → OFF' : 'OFF → ON'}`
        ),
        hint: 'Compact ctx',
        icon: <Sparkles className="w-4 h-4 text-amber-400" />,
        run: () => void onUpdateSettings({ tokenSaverMode: !settings.tokenSaverMode }),
      },
      {
        id: 'detect-local',
        category: tr(lang, 'Modelos & Proveedores', 'Models & Providers'),
        label: tr(lang, 'Detectar modelos locales (Ollama / LM Studio / Qwen)', 'Detect Local Models (Ollama / LM Studio / Qwen)'),
        hint: '$0 local',
        icon: <Server className="w-4 h-4 text-cyan-400" />,
        run: () => void onDetectLocalModels(),
      },
      {
        id: 'sync-gemini',
        category: tr(lang, 'Modelos & Proveedores', 'Models & Providers'),
        label: tr(lang, 'Sincronizar modelos en vivo: Google Gemini / Antigravity', 'Sync Live Models: Google Gemini / Antigravity'),
        hint: 'Realtime API',
        icon: <RefreshCw className="w-4 h-4 text-sky-400" />,
        run: () => void onSyncProviderModels('antigravity'),
      },
      {
        id: 'sync-openai',
        category: tr(lang, 'Modelos & Proveedores', 'Models & Providers'),
        label: tr(lang, 'Sincronizar modelos en vivo: OpenAI / ChatGPT', 'Sync Live Models: OpenAI / ChatGPT'),
        hint: 'Realtime API',
        icon: <RefreshCw className="w-4 h-4 text-emerald-400" />,
        run: () => void onSyncProviderModels('codex'),
      },
      {
        id: 'sync-claude',
        category: tr(lang, 'Modelos & Proveedores', 'Models & Providers'),
        label: tr(lang, 'Sincronizar modelos en vivo: Anthropic Claude', 'Sync Live Models: Anthropic Claude'),
        hint: 'Realtime API',
        icon: <RefreshCw className="w-4 h-4 text-amber-400" />,
        run: () => void onSyncProviderModels('claude'),
      },
      {
        id: 'copy-error-report',
        category: tr(lang, 'Logs & Diagnóstico', 'Logs & Diagnostics'),
        label: tr(lang, 'Copiar reporte de errores y warnings al portapapeles', 'Copy Error & Warning Diagnostic Report'),
        hint: 'logs/errors-warnings.log',
        icon: <FileWarning className="w-4 h-4 text-rose-400" />,
        run: () => void onCopyErrorReport(),
      },
      {
        id: 'open-logs-dir',
        category: tr(lang, 'Logs & Diagnóstico', 'Logs & Diagnostics'),
        label: tr(lang, 'Abrir carpeta de logs en el Explorador', 'Open Logs Folder in Explorer'),
        hint: 'Explorer',
        icon: <FileWarning className="w-4 h-4 text-amber-400" />,
        run: () => void onOpenLogsFolder(),
      },
      {
        id: 'toggle-terminal',
        category: tr(lang, 'Navegación', 'Navigation'),
        label: tr(lang, 'Abrir / Cerrar Terminal & Workbench (Ctrl+`)', 'Toggle Bottom Terminal & Workbench (Ctrl+`)'),
        hint: 'Ctrl+`',
        icon: <Terminal className="w-4 h-4 text-zinc-300" />,
        run: onToggleTerminal,
      },
      {
        id: 'nav-mission',
        category: tr(lang, 'Navegación', 'Navigation'),
        label: tr(lang, 'Ir a Centro de Mando (Planes .md)', 'Go to Mission Control (.md Plans)'),
        icon: <Command className="w-4 h-4 text-indigo-400" />,
        run: () => onSelectModule('mission'),
      },
      {
        id: 'nav-studio',
        category: tr(lang, 'Navegación', 'Navigation'),
        label: tr(lang, 'Ir a Estudio Directo (Chat + Branching)', 'Go to Direct Studio (Chat + Branching)'),
        icon: <Globe className="w-4 h-4 text-cyan-400" />,
        run: () => onSelectModule('studio'),
      },
      {
        id: 'nav-connections',
        category: tr(lang, 'Navegación', 'Navigation'),
        label: tr(lang, 'Ir a Conexiones, API Keys & Local LLM', 'Go to Connections, API Keys & Local LLM'),
        icon: <Cpu className="w-4 h-4 text-emerald-400" />,
        run: () => onSelectModule('connections'),
      },
    ];

    for (const id of PROVIDER_ORDER) {
      const meta = PROVIDERS_META[id];
      const st = statuses[id];
      const cfg = configs[id];
      list.push({
        id: `provider-${id}`,
        category: tr(lang, 'Cambiar Proveedor', 'Switch Provider'),
        label: `${meta.name} (${cfg?.model || meta.defaultModel})`,
        hint: st?.connected ? 'Connected' : 'Offline',
        icon: <Cpu className="w-4 h-4" style={{ color: meta.accentHex }} />,
        run: () => onJumpToProvider(id),
      });
    }

    return list;
  }, [
    lang,
    settings,
    configs,
    statuses,
    onUpdateSettings,
    onDetectLocalModels,
    onSyncProviderModels,
    onCopyErrorReport,
    onOpenLogsFolder,
    onToggleTerminal,
    onSelectModule,
    onJumpToProvider,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q) ||
        (a.hint && a.hint.toLowerCase().includes(q))
    );
  }, [actions, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-start justify-center pt-[12vh] px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-zinc-700/80 bg-[#10141e] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-zinc-800">
          <Search className="w-4 h-4 text-indigo-400 shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIdx((i) => Math.min(filtered.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && filtered[activeIdx]) {
                e.preventDefault();
                filtered[activeIdx].run();
                onClose();
              }
            }}
            placeholder={tr(
              lang,
              'Buscar comando, modelo, proveedor, Ollama, logs... (Esc para cerrar)',
              'Search commands, models, providers, Ollama, logs... (Esc to close)'
            )}
            className="flex-1 bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500 outline-none"
          />
          <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400">
            ESC
          </kbd>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-zinc-500">
              {tr(lang, 'Sin resultados para esta búsqueda.', 'No matching commands.')}
            </div>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => {
                  item.run();
                  onClose();
                }}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-left transition ${
                  idx === activeIdx
                    ? 'bg-indigo-600/25 border border-indigo-500/40 text-white'
                    : 'border border-transparent text-zinc-300 hover:bg-zinc-800/60'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="shrink-0">{item.icon}</span>
                  <div className="min-w-0">
                    <div className="text-xs font-medium truncate">{item.label}</div>
                    <div className="text-[10px] text-zinc-500">{item.category}</div>
                  </div>
                </div>
                {item.hint && (
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-400 shrink-0">
                    {item.hint}
                  </span>
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
