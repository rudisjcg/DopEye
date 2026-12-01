import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Camera,
  Copy,
  FileCode2,
  FolderOpen,
  GitBranch,
  RefreshCw,
  RotateCcw,
  CheckCircle2,
  FilePlus2,
  FileMinus2,
  FilePenLine,
} from 'lucide-react';
import type { CodeChangeFile, CodeSamplerSnapshot } from '@shared/types';

interface CodeSamplerViewProps {
  workspaceDir: string;
  refreshSignal: number;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function CodeSamplerView({
  workspaceDir,
  refreshSignal,
  onNotify,
}: CodeSamplerViewProps) {
  const [snapshot, setSnapshot] = useState<CodeSamplerSnapshot | null>(null);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const loadChanges = async () => {
    setLoading(true);
    try {
      const snap = await window.dopeyes.getCodeChanges(workspaceDir);
      setSnapshot(snap);
      if (snap.files.length > 0) {
        if (!selectedPath || !snap.files.some((f) => f.path === selectedPath)) {
          setSelectedPath(snap.files[0].path);
        }
      } else {
        setSelectedPath(null);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error leyendo cambios de código', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadChanges();
  }, [workspaceDir, refreshSignal]);

  const handleBaseline = async () => {
    setLoading(true);
    try {
      const snap = await window.dopeyes.captureCodeBaseline(workspaceDir);
      setSnapshot(snap);
      onNotify('Baseline capturado. Los próximos cambios de agentes aparecerán aquí.', 'success');
    } finally {
      setLoading(false);
    }
  };

  const handleRevert = async (file: CodeChangeFile) => {
    const res = await window.dopeyes.revertCodeFile(file.path, workspaceDir);
    onNotify(res.message, res.ok ? 'success' : 'error');
    if (res.ok) await loadChanges();
  };

  const selectedFile = snapshot?.files.find((f) => f.path === selectedPath) ?? null;

  const statusIcon = (s: CodeChangeFile['status']) => {
    if (s === 'added' || s === 'untracked') return <FilePlus2 className="w-3.5 h-3.5 text-emerald-400" />;
    if (s === 'deleted') return <FileMinus2 className="w-3.5 h-3.5 text-rose-400" />;
    return <FilePenLine className="w-3.5 h-3.5 text-amber-400" />;
  };

  return (
    <div className="h-full flex flex-col overflow-hidden bg-[#0b0e14]">
      {/* Header */}
      <div className="px-4 py-3 border-b border-zinc-800/80 bg-[#0e1118] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
            <FileCode2 className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-white">CodeSampler</h2>
              {snapshot?.isGitRepo ? (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 flex items-center gap-1 font-mono">
                  <GitBranch className="w-3 h-3" />
                  {snapshot.branch || 'git'}
                </span>
              ) : (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400 border border-zinc-700">
                  Snapshot Local
                </span>
              )}
            </div>
            <div className="text-[11px] text-zinc-400 flex items-center gap-2">
              <span>{snapshot?.files.length ?? 0} archivos con cambios</span>
              <span className="text-emerald-400 font-mono">+{snapshot?.totalAdditions ?? 0}</span>
              <span className="text-rose-400 font-mono">-{snapshot?.totalDeletions ?? 0}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleBaseline()}
            disabled={loading}
            className="px-2.5 py-1.5 rounded-lg bg-zinc-800/90 hover:bg-zinc-700 border border-zinc-700 text-[11px] text-zinc-200 flex items-center gap-1.5 transition"
            title="Guarda el estado actual para comparar próximos cambios"
          >
            <Camera className="w-3.5 h-3.5 text-cyan-400" />
            Baseline
          </button>
          <button
            type="button"
            onClick={() => void loadChanges()}
            disabled={loading}
            className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-medium flex items-center gap-1.5 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refrescar
          </button>
        </div>
      </div>

      {/* Body */}
      {!snapshot || snapshot.files.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mb-3"
          >
            <CheckCircle2 className="w-6 h-6 text-emerald-400" />
          </motion.div>
          <p className="text-sm font-medium text-zinc-200">Workspace limpio · Sin cambios pendientes</p>
          <p className="text-xs text-zinc-500 mt-1 max-w-sm">
            Cuando Claude, Codex o Antigravity editen archivos en tu proyecto, verás el diff línea por
            línea aquí en tiempo real.
          </p>
        </div>
      ) : (
        <div className="flex-1 grid grid-cols-12 min-h-0">
          {/* Changed Files Sidebar */}
          <div className="col-span-4 border-r border-zinc-800/80 overflow-y-auto p-2 space-y-1 bg-[#0c0f15]">
            {snapshot.files.map((file) => {
              const active = file.path === selectedPath;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedPath(file.path)}
                  className={`w-full text-left px-2.5 py-2 rounded-lg border transition flex items-center justify-between gap-2 ${
                    active
                      ? 'bg-indigo-500/15 border-indigo-500/40 text-white'
                      : 'bg-transparent border-transparent hover:bg-zinc-800/50 text-zinc-300'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {statusIcon(file.status)}
                    <span className="text-xs font-mono truncate" title={file.path}>
                      {file.path}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 text-[10px] font-mono shrink-0">
                    {file.additions > 0 && <span className="text-emerald-400">+{file.additions}</span>}
                    {file.deletions > 0 && <span className="text-rose-400">-{file.deletions}</span>}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Diff Viewer */}
          <div className="col-span-8 flex flex-col min-h-0">
            {selectedFile ? (
              <>
                <div className="px-3.5 py-2 border-b border-zinc-800/80 bg-zinc-900/50 flex items-center justify-between gap-2 shrink-0">
                  <span className="text-xs font-mono text-zinc-200 truncate">
                    {selectedFile.path}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(selectedFile.diff);
                        onNotify('Diff copiado al portapapeles.', 'success');
                      }}
                      className="px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-300 flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" />
                      Patch
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        window.dopeyes.openPathInExplorer(`${workspaceDir}/${selectedFile.path}`)
                      }
                      className="px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-300 flex items-center gap-1"
                    >
                      <FolderOpen className="w-3 h-3" />
                      Abrir
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRevert(selectedFile)}
                      className="px-2 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-[11px] text-rose-300 flex items-center gap-1"
                      title="Revertir este archivo"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Revertir
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-auto p-3 font-mono text-[11.5px] leading-relaxed bg-[#090b10]">
                  {selectedFile.diff.split(/\r?\n/).map((line, i) => {
                    let cls = 'text-zinc-300';
                    if (line.startsWith('@@')) cls = 'text-cyan-300 bg-cyan-500/10 px-2 py-0.5 rounded my-1';
                    else if (line.startsWith('+++') || line.startsWith('---')) cls = 'text-zinc-500';
                    else if (line.startsWith('+')) cls = 'text-emerald-300 bg-emerald-500/10';
                    else if (line.startsWith('-')) cls = 'text-rose-300 bg-rose-500/10';
                    return (
                      <div key={i} className={`px-2 whitespace-pre ${cls}`}>
                        {line || ' '}
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center text-xs text-zinc-500">
                Selecciona un archivo para inspeccionar su diff.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
