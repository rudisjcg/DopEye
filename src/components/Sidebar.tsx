import React, { useState } from 'react';
import {
  Activity,
  Brain,
  ChevronDown,
  ChevronRight,
  Compass,
  FileCode2,
  FolderOpen,
  Globe,
  Layers,
  LayoutGrid,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Plus,
  Puzzle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import type {
  ModuleId,
  ProviderConfig,
  ProviderId,
  ProviderStatus,
  ProviderUsageSummary,
} from '@shared/types';
import { PROVIDER_ORDER, PROVIDERS_META } from '@shared/providers-meta';
import { ProviderIcon } from './ProviderBadge';
import { SidebarMiniUsage } from './UsagePanel';

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  activeModule: ModuleId;
  dockedModule: ModuleId | null;
  onSelectModule: (mod: ModuleId) => void;
  onDockModule: (mod: ModuleId | null) => void;
  configs: Record<ProviderId, ProviderConfig>;
  statuses: Record<ProviderId, ProviderStatus>;
  usage: Record<ProviderId, ProviderUsageSummary>;
  workspaceDir: string;
  onPickWorkspace: () => void;
  onRefreshStatuses: () => void;
  refreshing: boolean;
  onJumpToProvider: (id: ProviderId) => void;
  counts: {
    missions: number;
    artifacts: number;
    runningAgents: number;
    brainSymbols: number;
    genUis: number;
  };
}

export function Sidebar({
  collapsed,
  onToggleCollapse,
  activeModule,
  dockedModule,
  onSelectModule,
  onDockModule,
  configs,
  statuses,
  usage,
  workspaceDir,
  onPickWorkspace,
  onRefreshStatuses,
  refreshing,
  onJumpToProvider,
  counts,
}: SidebarProps) {
  // Progressive disclosure: advanced tools closed by default!
  const [toolsOpen, setToolsOpen] = useState(false);

  const connectedProviders = PROVIDER_ORDER.filter((id) => statuses[id]?.connected);

  const primaryItems: {
    id: ModuleId;
    label: string;
    icon: React.ReactNode;
    badge?: string;
  }[] = [
    {
      id: 'mission',
      label: 'Centro de Mando',
      icon: <Compass className="w-4 h-4" />,
      badge: counts.missions > 0 ? String(counts.missions) : undefined,
    },
    {
      id: 'studio',
      label: 'Estudio Directo',
      icon: <Wrench className="w-4 h-4" />,
    },
    {
      id: 'brain',
      label: 'Cerebro Proyecto',
      icon: <Brain className="w-4 h-4" />,
      badge: counts.brainSymbols > 0 ? String(counts.brainSymbols) : undefined,
    },
    {
      id: 'extensions',
      label: 'Marketplace & Skills',
      icon: <Puzzle className="w-4 h-4" />,
    },
    {
      id: 'connections',
      label: 'Conexiones & Auth',
      icon: <Plug className="w-4 h-4" />,
      badge: `${connectedProviders.length}/${PROVIDER_ORDER.length}`,
    },
  ];

  const advancedItems: {
    id: ModuleId;
    label: string;
    icon: React.ReactNode;
    badge?: string;
    pulse?: boolean;
  }[] = [
    {
      id: 'codesampler',
      label: 'CodeSampler',
      icon: <FileCode2 className="w-4 h-4" />,
    },
    {
      id: 'genui',
      label: 'UI Generativa',
      icon: <LayoutGrid className="w-4 h-4" />,
      badge: counts.genUis > 0 ? String(counts.genUis) : undefined,
    },
    {
      id: 'tracker',
      label: 'Tracking Agentes',
      icon: <Activity className="w-4 h-4" />,
      badge: counts.runningAgents > 0 ? `${counts.runningAgents}` : undefined,
      pulse: counts.runningAgents > 0,
    },
    {
      id: 'webview',
      label: 'WebView Pestañas',
      icon: <Globe className="w-4 h-4" />,
    },
    {
      id: 'vault',
      label: 'Bóveda Assets',
      icon: <Layers className="w-4 h-4" />,
      badge: counts.artifacts > 0 ? String(counts.artifacts) : undefined,
    },
  ];

  const renderNavBtn = (item: {
    id: ModuleId;
    label: string;
    icon: React.ReactNode;
    badge?: string;
    pulse?: boolean;
  }) => {
    const active = activeModule === item.id;
    const docked = dockedModule === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onSelectModule(item.id)}
        title={collapsed ? item.label : `${item.label} (clic derecho para abrir a la derecha)`}
        onContextMenu={(e) => {
          e.preventDefault();
          onDockModule(docked ? null : item.id);
        }}
        className={`w-full flex items-center ${
          collapsed ? 'justify-center px-0' : 'justify-between px-2.5'
        } py-2 rounded-lg text-xs font-medium transition ${
          active
            ? 'bg-indigo-500/15 text-white border border-indigo-500/30'
            : docked
              ? 'bg-cyan-500/10 text-cyan-200 border border-cyan-500/25'
              : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/50 border border-transparent'
        }`}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <span
            className={
              active
                ? 'text-indigo-400'
                : item.pulse
                  ? 'text-emerald-400 animate-pulse'
                  : 'text-zinc-500'
            }
          >
            {item.icon}
          </span>
          {!collapsed && <span className="truncate">{item.label}</span>}
        </span>
        {!collapsed && item.badge && (
          <span
            className={`text-[9.5px] px-1.5 py-0.5 rounded-full shrink-0 ${
              item.pulse
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                : active
                  ? 'bg-indigo-500/30 text-indigo-200'
                  : 'bg-zinc-800 text-zinc-400'
            }`}
          >
            {item.badge}
          </span>
        )}
      </button>
    );
  };

  const shortWorkspace =
    workspaceDir.length > 22 ? `…${workspaceDir.slice(-20)}` : workspaceDir;

  return (
    <aside
      className={`${
        collapsed ? 'w-16' : 'w-56'
      } shrink-0 border-r border-zinc-800/80 bg-[#0d1017] flex flex-col justify-between select-none transition-all duration-200`}
    >
      <div className="flex flex-col min-h-0 flex-1">
        {/* Brand */}
        <div className="px-3 py-3 border-b border-zinc-800/70 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-500 via-emerald-500 to-cyan-400 flex items-center justify-center shadow-lg shadow-indigo-500/20 shrink-0">
              <Sparkles className="w-4 h-4 text-white" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="text-sm font-bold tracking-tight text-white">DopEyes</div>
                <p className="text-[10px] text-zinc-500 truncate">Local AI Hub</p>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onToggleCollapse}
            className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800/60 transition"
            title={collapsed ? 'Expandir menú' : 'Contraer menú'}
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* Clean Primary Navigation */}
        <nav className="p-2 space-y-0.5 overflow-y-auto flex-1">
          {primaryItems.map(renderNavBtn)}

          {/* Collapsible Advanced Tools (CLOSED by default) */}
          <div className="pt-2 mt-2 border-t border-zinc-800/60">
            {!collapsed ? (
              <button
                type="button"
                onClick={() => setToolsOpen((v) => !v)}
                className="w-full flex items-center justify-between px-2 py-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-zinc-500 hover:text-zinc-200 transition"
              >
                <span className="flex items-center gap-1">
                  {toolsOpen ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                  Herramientas
                </span>
                {counts.runningAgents > 0 && !toolsOpen && (
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                )}
              </button>
            ) : null}

            {(toolsOpen || collapsed) && (
              <div className="space-y-0.5 mt-1">{advancedItems.map(renderNavBtn)}</div>
            )}
          </div>

          {/* ONLY CONNECTED Subscriptions */}
          {!collapsed && (
            <div className="pt-3 mt-2 border-t border-zinc-800/70">
              <div className="flex items-center justify-between px-1.5 mb-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Conectadas ({connectedProviders.length})
                </span>
                <button
                  type="button"
                  onClick={onRefreshStatuses}
                  disabled={refreshing}
                  className="text-zinc-500 hover:text-zinc-200 p-0.5 rounded"
                  title="Actualizar conexiones"
                >
                  <RefreshCw className={`w-3 h-3 ${refreshing ? 'animate-spin text-indigo-400' : ''}`} />
                </button>
              </div>

              {connectedProviders.length === 0 ? (
                <button
                  type="button"
                  onClick={() => onSelectModule('connections')}
                  className="w-full px-2.5 py-2 rounded-lg border border-dashed border-zinc-800 hover:border-indigo-500/40 bg-zinc-900/40 text-[11px] text-zinc-400 hover:text-indigo-200 flex items-center justify-center gap-1.5 transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Conectar suscripción
                </button>
              ) : (
                <div className="space-y-1">
                  {connectedProviders.map((id) => {
                    const meta = PROVIDERS_META[id];
                    const cfg = configs[id];
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onJumpToProvider(id)}
                        className="w-full px-2 py-1.5 rounded-lg hover:bg-zinc-800/60 transition text-left"
                        title={`${meta.name} · ${cfg.model}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span style={{ color: meta.accentHex }}>
                              <ProviderIcon id={id} className="w-3.5 h-3.5" />
                            </span>
                            <div className="min-w-0">
                              <div className="text-[11.5px] font-medium text-zinc-200 truncate">
                                {meta.name}
                              </div>
                              <div className="text-[9.5px] font-mono text-zinc-500 truncate">
                                {cfg.model}
                              </div>
                            </div>
                          </div>
                          <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.7)] shrink-0" />
                        </div>
                        <SidebarMiniUsage usage={usage[id]} />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </nav>
      </div>

      {/* Minimal Footer */}
      <div className="p-2 border-t border-zinc-800/70 space-y-1.5">
        <button
          type="button"
          onClick={onPickWorkspace}
          className={`w-full flex items-center ${
            collapsed ? 'justify-center' : 'gap-2 px-2'
          } py-1.5 rounded-lg bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 text-left transition`}
          title={`Proyecto: ${workspaceDir}`}
        >
          <FolderOpen className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          {!collapsed && (
            <div className="min-w-0">
              <div className="text-[9.5px] text-zinc-500">Proyecto</div>
              <div className="text-[11px] font-mono text-zinc-300 truncate">{shortWorkspace}</div>
            </div>
          )}
        </button>

        {!collapsed && (
          <div className="flex items-center gap-1.5 px-1.5 text-[9.5px] text-zinc-500">
            <ShieldCheck className="w-3 h-3 text-emerald-500 shrink-0" />
            <span>3 Capas DPAPI · Local</span>
          </div>
        )}
      </div>
    </aside>
  );
}
