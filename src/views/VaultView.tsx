import React, { useState } from 'react';
import { AudioLines, Box, Copy, FileCode2, FolderOpen, Layers } from 'lucide-react';
import type { Artifact } from '@shared/types';
import { ProviderBadge } from '../components/ProviderBadge';
import { ModelViewer3D } from '../components/ModelViewer3D';
import { AudioPlayerCard } from '../components/AudioPlayerCard';

interface VaultViewProps {
  artifacts: Artifact[];
  artifactsDir: string;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function VaultView({ artifacts, artifactsDir, onNotify }: VaultViewProps) {
  const [filter, setFilter] = useState<'all' | 'model3d' | 'audio' | 'text'>('all');
  const [selected, setSelected] = useState<Artifact | null>(artifacts[0] ?? null);

  const filtered = artifacts.filter((a) => {
    if (filter === 'all') return true;
    if (filter === 'text') return a.type === 'text' || a.type === 'code';
    return a.type === filter;
  });

  const copyContent = async (text: string) => {
    await navigator.clipboard.writeText(text);
    onNotify('Contenido copiado al portapapeles.', 'success');
  };

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-6 py-4 border-b border-zinc-800/80 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-white">Bóveda de Assets Locales</h1>
          <p className="text-xs text-zinc-400">
            Modelos 3D (.glb), audios (.mp3) y resultados generados por todas tus IAs.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-lg bg-zinc-900 border border-zinc-800 p-0.5 text-xs">
            {(
              [
                ['all', 'Todos'],
                ['model3d', 'Modelos 3D'],
                ['audio', 'Audio'],
                ['text', 'Código / Texto'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k)}
                className={`px-2.5 py-1 rounded-md transition ${
                  filter === k ? 'bg-indigo-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => window.dopeyes.openPathInExplorer(artifactsDir)}
            className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs text-zinc-200 flex items-center gap-1.5"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Abrir carpeta
          </button>
        </div>
      </div>

      {/* Body Split */}
      {filtered.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
          <div className="w-12 h-12 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center mb-3">
            <Layers className="w-6 h-6 text-zinc-600" />
          </div>
          <p className="text-sm font-medium text-zinc-300">Aún no hay assets guardados aquí</p>
          <p className="text-xs text-zinc-500 mt-1 max-w-sm">
            Ejecuta una misión en el Centro de Mando o genera código, modelos 3D o voces en el
            Estudio Directo para verlos aquí automáticamente.
          </p>
        </div>
      ) : (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0">
          {/* List */}
          <div className="lg:col-span-5 border-r border-zinc-800/80 overflow-y-auto p-3 space-y-2">
            {filtered.map((art) => {
              const isSelected = selected?.id === art.id;
              return (
                <button
                  key={art.id}
                  type="button"
                  onClick={() => setSelected(art)}
                  className={`w-full text-left rounded-xl p-3 border transition flex items-start gap-3 ${
                    isSelected
                      ? 'bg-indigo-500/10 border-indigo-500/40'
                      : 'bg-zinc-900/50 border-zinc-800/80 hover:border-zinc-700'
                  }`}
                >
                  <div className="w-9 h-9 rounded-lg bg-zinc-950 border border-zinc-800 flex items-center justify-center shrink-0">
                    {art.type === 'model3d' ? (
                      <Box className="w-4 h-4 text-purple-400" />
                    ) : art.type === 'audio' ? (
                      <AudioLines className="w-4 h-4 text-rose-400" />
                    ) : (
                      <FileCode2 className="w-4 h-4 text-sky-400" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-zinc-100 truncate">{art.title}</div>
                    <div className="flex items-center gap-2 mt-1.5">
                      <ProviderBadge id={art.provider} size="xs" />
                      <span className="text-[10px] text-zinc-500">
                        {new Date(art.createdAt).toLocaleString()}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Inspector */}
          <div className="lg:col-span-7 overflow-y-auto p-5">
            {selected ? (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-bold text-white">{selected.title}</h2>
                    <div className="flex items-center gap-2 mt-1">
                      <ProviderBadge id={selected.provider} size="xs" />
                      <span className="text-[11px] text-zinc-500">
                        {new Date(selected.createdAt).toLocaleString()}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {selected.content && (
                      <button
                        type="button"
                        onClick={() => void copyContent(selected.content!)}
                        className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-200 flex items-center gap-1.5"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Copiar
                      </button>
                    )}
                    {selected.filePath && (
                      <button
                        type="button"
                        onClick={() => window.dopeyes.openPathInExplorer(selected.filePath!)}
                        className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-200 flex items-center gap-1.5"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        Explorador
                      </button>
                    )}
                  </div>
                </div>

                {selected.type === 'model3d' && selected.assetUrl && (
                  <ModelViewer3D
                    assetUrl={selected.assetUrl}
                    filePath={selected.filePath}
                    title={selected.title}
                    heightClass="h-[420px]"
                  />
                )}

                {selected.type === 'audio' && selected.assetUrl && (
                  <AudioPlayerCard
                    assetUrl={selected.assetUrl}
                    filePath={selected.filePath}
                    title={selected.title}
                  />
                )}

                {selected.content && (
                  <pre className="rounded-xl border border-zinc-800 bg-zinc-950 p-4 text-xs font-mono text-zinc-200 whitespace-pre-wrap overflow-x-auto leading-relaxed">
                    {selected.content}
                  </pre>
                )}

                {selected.filePath && (
                  <div className="text-[11px] font-mono text-zinc-500 bg-zinc-900/70 border border-zinc-800 rounded-lg px-3 py-2 break-all">
                    {selected.filePath}
                  </div>
                )}
              </div>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-zinc-500">
                Selecciona un asset para inspeccionarlo.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
