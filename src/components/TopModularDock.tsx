import React, { useState } from 'react';
import {
  Activity,
  Brain,
  ChevronDown,
  Columns2,
  FolderGit2,
  FolderPlus,
  LayoutGrid,
  Loader2,
  Maximize2,
} from 'lucide-react';
import type { ModuleId, ProjectBrain } from '@shared/types';

export interface WorkspacePreset {
  id: string;
  label: string;
  left: ModuleId;
  right: ModuleId | null;
}

export const WORKSPACE_PRESETS: WorkspacePreset[] = [
  { id: 'focus', label: '1 Panel (Enfoque limpio)', left: 'mission', right: null },
  { id: 'orch-tracker', label: 'Mando + Tracking Agentes', left: 'mission', right: 'tracker' },
  { id: 'code-sampler', label: 'Mando + CodeSampler', left: 'mission', right: 'codesampler' },
  { id: 'brain-split', label: 'Mando + Cerebro Matrix', left: 'mission', right: 'brain' },
  { id: 'gen-ui', label: 'Mando + UI Generativa', left: 'mission', right: 'genui' },
  { id: 'web-split', label: 'Estudio + WebView', left: 'studio', right: 'webview' },
];

const DOCK_OPTIONS: Array<{ id: ModuleId | 'none'; label: string }> = [
  { id: 'none', label: 'Panel derecho: Cerrado' },
  { id: 'brain', label: 'Cerebro Matrix' },
  { id: 'tracker', label: 'Tracking Agentes' },
  { id: 'codesampler', label: 'CodeSampler' },
  { id: 'genui', label: 'UI Generativa' },
  { id: 'webview', label: 'WebView Pestañas' },
  { id: 'studio', label: 'Estudio Directo' },
  { id: 'extensions', label: 'Marketplace & Skills' },
  { id: 'vault', label: 'Bóveda Assets' },
];

interface TopModularDockProps {
  activeModule: ModuleId;
  dockedModule: ModuleId | null;
  workspaceDir: string;
  recentWorkspaces: string[];
  onPickWorkspace: () => Promise<void>;
  onSwitchWorkspace: (dir: string) => Promise<void>;
  onApplyPreset: (preset: WorkspacePreset) => void;
  onDockChange: (mod: ModuleId | null) => void;
  brain: ProjectBrain | null;
  generatingBrain: boolean;
  onGenerateBrain: () => Promise<void>;
  onOpenBrainView: () => void;
  runningAgentsCount: number;
  onOpenTracker: () => void;
}

export function TopModularDock({
  activeModule,
  dockedModule,
  workspaceDir,
  recentWorkspaces,
  onPickWorkspace,
  onSwitchWorkspace,
  onApplyPreset,
  onDockChange,
  brain,
  generatingBrain,
  onGenerateBrain,
  onOpenBrainView,
  runningAgentsCount,
  onOpenTracker,
}: TopModularDockProps) {
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [layoutMenuOpen, setLayoutMenuOpen] = useState(false);
  const projectName = workspaceDir.split(/[/\\]/).filter(Boolean).pop() || workspaceDir;

  return (
    <header className="h-11 px-3 border-b border-zinc-800/80 bg-[#0d1017]/95 flex items-center justify-between gap-2 shrink-0 select-none relative z-30">
      {/* Left: Clean Project Connector + Collapsible Layout Dropdown */}
      <div className="flex items-center gap-2 min-w-0">
        {/* Project Selector */}
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => {
              setProjectMenuOpen((v) => !v);
              setLayoutMenuOpen(false);
            }}
            className="px-2.5 py-1 rounded-lg bg-emerald-500/12 hover:bg-emerald-500/20 border border-emerald-500/35 text-emerald-200 text-[11px] font-semibold flex items-center gap-1.5 transition"
            title={`Proyecto conectado: ${workspaceDir}`}
          >
            <FolderGit2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="max-w-[160px] truncate">{projectName}</span>
            <ChevronDown className="w-3 h-3 text-emerald-400/70" />
          </button>

          {projectMenuOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setProjectMenuOpen(false)} />
              <div className="absolute left-0 top-9 z-50 w-72 rounded-xl border border-zinc-700 bg-[#10141e] shadow-2xl p-2 space-y-1.5">
                <div className="px-2 py-1">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                    Proyecto conectado
                  </div>
                  <div className="text-[11px] font-mono text-emerald-300 truncate mt-0.5">
                    {workspaceDir}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setProjectMenuOpen(false);
                    void onPickWorkspace();
                  }}
                  className="w-full px-2.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  Conectar carpeta de proyecto...
                </button>

                {recentWorkspaces.length > 0 && (
                  <div className="pt-1 border-t border-zinc-800 space-y-0.5">
                    <div className="px-2 text-[10px] uppercase tracking-wider text-zinc-500">
                      Recientes
                    </div>
                    {recentWorkspaces.map((dir) => {
                      const label = dir.split(/[/\\]/).filter(Boolean).pop() || dir;
                      const isCurrent = dir === workspaceDir;
                      return (
                        <button
                          key={dir}
                          type="button"
                          onClick={() => {
                            setProjectMenuOpen(false);
                            void onSwitchWorkspace(dir);
                          }}
                          className={`w-full text-left px-2 py-1.5 rounded-lg text-xs flex items-center justify-between gap-2 transition ${
                            isCurrent
                              ? 'bg-emerald-500/15 text-emerald-200'
                              : 'text-zinc-300 hover:bg-zinc-800'
                          }`}
                          title={dir}
                        >
                          <span className="truncate font-medium">{label}</span>
                          {isCurrent && <span className="text-[9.5px] text-emerald-400">Activo</span>}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Collapsible Layouts Dropdown (Clean, no toolbar clutter) */}
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => {
              setLayoutMenuOpen((v) => !v);
              setProjectMenuOpen(false);
            }}
            className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 text-[11px] font-medium flex items-center gap-1.5 transition"
          >
            <LayoutGrid className="w-3.5 h-3.5 text-indigo-400" />
            <span>Vistas</span>
            <ChevronDown className="w-3 h-3 text-zinc-500" />
          </button>

          {layoutMenuOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setLayoutMenuOpen(false)} />
              <div className="absolute left-0 top-9 z-50 w-56 rounded-xl border border-zinc-700 bg-[#10141e] shadow-2xl p-1.5 space-y-0.5">
                {WORKSPACE_PRESETS.map((preset) => {
                  const isMatch = activeModule === preset.left && dockedModule === preset.right;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setLayoutMenuOpen(false);
                        onApplyPreset(preset);
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs transition ${
                        isMatch
                          ? 'bg-indigo-500/20 text-indigo-200 font-medium'
                          : 'text-zinc-300 hover:bg-zinc-800'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Right: Only Active Agents (when running) + Brain + Right Split Toggle */}
      <div className="flex items-center gap-1.5 shrink-0">
        {runningAgentsCount > 0 && (
          <button
            type="button"
            onClick={onOpenTracker}
            className="px-2.5 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1.5 border bg-emerald-500/15 border-emerald-500/40 text-emerald-200 animate-pulse-ring transition"
          >
            <Activity className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
            <span>{runningAgentsCount} en vivo</span>
          </button>
        )}

        <button
          type="button"
          disabled={generatingBrain}
          onClick={() => {
            if (!brain) void onGenerateBrain();
            else onOpenBrainView();
          }}
          className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-emerald-600/90 to-cyan-600/90 hover:from-emerald-500 hover:to-cyan-500 text-white text-[11px] font-semibold flex items-center gap-1.5 shadow-md shadow-emerald-600/15 transition"
        >
          {generatingBrain ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Brain className="w-3.5 h-3.5" />
          )}
          <span>
            {generatingBrain
              ? 'Indexando...'
              : brain
                ? `Cerebro (${brain.totalSymbols})`
                : 'Generar Cerebro'}
          </span>
        </button>

        <div className="flex items-center gap-1 bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-1">
          <Columns2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <select
            value={dockedModule ?? 'none'}
            onChange={(e) =>
              onDockChange(e.target.value === 'none' ? null : (e.target.value as ModuleId))
            }
            className="bg-transparent text-[11px] text-zinc-200 outline-none"
            title="Acoplar panel secundario a la derecha"
          >
            {DOCK_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id} className="bg-zinc-950 text-zinc-100">
                {opt.label}
              </option>
            ))}
          </select>
          {dockedModule && (
            <button
              type="button"
              onClick={() => onDockChange(null)}
              className="text-zinc-500 hover:text-white ml-0.5"
              title="Cerrar panel derecho"
            >
              <Maximize2 className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
