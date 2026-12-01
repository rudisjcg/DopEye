import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Expand,
  FolderOpen,
  Layers,
  Maximize2,
  Minimize2,
  Minus,
  Network,
  Plus,
  RotateCcw,
  Shrink,
  Sparkles,
  X,
} from 'lucide-react';
import type { BrainFileNode, BrainSymbol, ProjectBrain } from '@shared/types';

interface BrainNeuralGraphProps {
  brain: ProjectBrain;
  search: string;
  workspaceDir: string;
}

interface ModuleNode {
  kind: 'module';
  id: string;
  file: BrainFileNode;
  shortName: string;
  folder: string;
  hemisphere: 'left' | 'right';
  x: number;
  y: number;
  expanded: boolean;
  color: string;
  symbolCount: number;
  connections: number;
}

interface SymbolNode {
  kind: 'symbol';
  id: string;
  parentModuleId: string;
  symbol: BrainSymbol;
  x: number;
  y: number;
  color: string;
  degree: number;
}

interface SynapticEdge {
  id: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  fromId: string;
  toId: string;
  fromModuleId: string;
  toModuleId: string;
  crossHemisphere: boolean;
  isParentLink?: boolean;
  weight: number;
}

const KIND_COLORS: Record<BrainSymbol['kind'], string> = {
  component: '#22d3ee', // cyan
  function: '#10b981',  // matrix emerald
  class: '#e879f9',     // fuchsia
  hook: '#38bdf8',      // sky
  method: '#34d399',    // mint
  ipc: '#f59e0b',       // amber
  route: '#fb7185',     // rose
  const: '#a78bfa',     // violet
};

const KIND_LABELS: Record<BrainSymbol['kind'], string> = {
  component: 'Componente',
  function: 'Función',
  class: 'Clase',
  hook: 'Hook',
  method: 'Método',
  ipc: 'IPC',
  route: 'Ruta',
  const: 'Const',
};

/** Ultra-lightweight Matrix Rain background (capped ~20 FPS) */
function MatrixRainCanvas({ active }: { active: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const glyphs = '01アイウエオカキクケコサシスセソタチツテト<>/{}[]λΣ';
    const fontSize = 14;
    let width = (canvas.width = canvas.offsetWidth || 1200);
    let height = (canvas.height = canvas.offsetHeight || 720);
    let cols = Math.floor(width / (fontSize * 1.4));
    let drops = Array.from({ length: cols }, () => Math.random() * -35);

    const onResize = () => {
      if (!canvas) return;
      width = canvas.width = canvas.offsetWidth || 1200;
      height = canvas.height = canvas.offsetHeight || 720;
      cols = Math.floor(width / (fontSize * 1.4));
      drops = Array.from({ length: cols }, (_, i) => drops[i] ?? Math.random() * -30);
    };

    const obs = new ResizeObserver(onResize);
    obs.observe(canvas);

    let rafId = 0;
    let lastDraw = 0;

    const draw = (ts: number) => {
      rafId = requestAnimationFrame(draw);
      if (ts - lastDraw < 52) return;
      lastDraw = ts;

      ctx.fillStyle = 'rgba(3, 8, 7, 0.22)';
      ctx.fillRect(0, 0, width, height);

      ctx.font = `${fontSize}px Consolas, monospace`;
      for (let i = 0; i < drops.length; i++) {
        const ch = glyphs[Math.floor(Math.random() * glyphs.length)];
        const x = i * fontSize * 1.4;
        const y = drops[i] * fontSize;
        ctx.fillStyle = Math.random() > 0.95 ? 'rgba(110, 231, 183, 0.42)' : 'rgba(16, 185, 129, 0.13)';
        ctx.fillText(ch, x, y);
        if (y > height && Math.random() > 0.978) drops[i] = 0;
        drops[i] += 0.55;
      }
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      obs.disconnect();
    };
  }, [active]);

  if (!active) return null;
  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full pointer-events-none opacity-75"
    />
  );
}

export function BrainNeuralGraph({ brain, search, workspaceDir }: BrainNeuralGraphProps) {
  const [matrixFx, setMatrixFx] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [spread, setSpread] = useState<number>(1.25); // Expansión slider (0.85 .. 2.2)
  const [expandedModules, setExpandedModules] = useState<Set<string>>(() => {
    // Expand the top 2 most connected files initially so the graph starts clean AND alive
    const sorted = [...brain.files]
      .filter((f) => f.symbols.length > 0)
      .sort((a, b) => b.symbols.length - a.symbols.length);
    return new Set(sorted.slice(0, 2).map((f) => f.path));
  });
  const [kindFilter, setKindFilter] = useState<'all' | BrainSymbol['kind']>('all');
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [selectedSymbolId, setSelectedSymbolId] = useState<string | null>(null);
  const [selectedModuleId, setSelectedModuleId] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(0.88);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [nodeOffsets, setNodeOffsets] = useState<Record<string, { dx: number; dy: number }>>({});

  const svgRef = useRef<SVGSVGElement | null>(null);
  const panDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );
  const nodeDragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origDx: number;
    origDy: number;
  } | null>(null);

  // Reset offsets when project changes
  useEffect(() => {
    setNodeOffsets({});
    const sorted = [...brain.files]
      .filter((f) => f.symbols.length > 0)
      .sort((a, b) => b.symbols.length - a.symbols.length);
    setExpandedModules(new Set(sorted.slice(0, 2).map((f) => f.path)));
    setSelectedSymbolId(null);
    setSelectedModuleId(null);
  }, [brain.id]);

  // Escape exits fullscreen
  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen]);

  const toggleExpandModule = (filePath: string) => {
    setExpandedModules((prev) => {
      const next = new Set(prev);
      if (next.has(filePath)) next.delete(filePath);
      else next.add(filePath);
      return next;
    });
  };

  const expandAll = () => {
    setExpandedModules(new Set(brain.files.filter((f) => f.symbols.length > 0).map((f) => f.path)));
    setSpread((s) => Math.max(s, 1.55));
  };

  const collapseAll = () => {
    setExpandedModules(new Set());
    setSelectedSymbolId(null);
  };

  const resetCamera = () => {
    setZoom(0.88);
    setPan({ x: 0, y: 0 });
    setNodeOffsets({});
  };

  // Compute collision-free, spacious dual-hemisphere module + expandable neuron layout
  const { modules, symbols, edges, incomingMap, outgoingMap } = useMemo(() => {
    const q = search.trim().toLowerCase();
    const allFilesWithSymbols = brain.files.filter((f) => f.symbols.length > 0);

    const allSymbols = allFilesWithSymbols.flatMap((f) => f.symbols);
    const nameToSymbol = new Map<string, BrainSymbol>();
    for (const s of allSymbols) {
      if (!nameToSymbol.has(s.name)) nameToSymbol.set(s.name, s);
    }

    // Build incoming/outgoing maps for inspector
    const incMap = new Map<string, BrainSymbol[]>();
    const outMap = new Map<string, BrainSymbol[]>();
    const fileConnCount = new Map<string, number>();

    for (const sym of allSymbols) {
      for (const calleeName of sym.calls) {
        const target = nameToSymbol.get(calleeName);
        if (!target || target.id === sym.id) continue;
        outMap.set(sym.id, [...(outMap.get(sym.id) ?? []), target]);
        incMap.set(target.id, [...(incMap.get(target.id) ?? []), sym]);
        if (target.filePath !== sym.filePath) {
          fileConnCount.set(sym.filePath, (fileConnCount.get(sym.filePath) ?? 0) + 1);
          fileConnCount.set(target.filePath, (fileConnCount.get(target.filePath) ?? 0) + 1);
        }
      }
    }

    // Filter files by search or kind
    const matchingFiles = allFilesWithSymbols
      .filter((f) => {
        const syms = f.symbols.filter((s) => kindFilter === 'all' || s.kind === kindFilter);
        if (syms.length === 0) return false;
        if (!q) return true;
        return (
          f.path.toLowerCase().includes(q) ||
          syms.some(
            (s) => s.name.toLowerCase().includes(q) || s.signature.toLowerCase().includes(q)
          )
        );
      })
      .sort((a, b) => {
        const scoreA = (fileConnCount.get(a.path) ?? 0) * 3 + a.symbols.length;
        const scoreB = (fileConnCount.get(b.path) ?? 0) * 3 + b.symbols.length;
        return scoreB - scoreA;
      })
      .slice(0, 36);

    // Split into Left Hemisphere (Backend / Electron / Services / Shared / Core)
    // and Right Hemisphere (UI / Components / Views / Hooks / Src)
    const leftFiles: BrainFileNode[] = [];
    const rightFiles: BrainFileNode[] = [];
    for (const f of matchingFiles) {
      const isUi =
        /(^|\/)(src|components|views|pages|ui|app)\//i.test(f.path) ||
        f.path.endsWith('.tsx') ||
        f.path.endsWith('.jsx');
      if (isUi) rightFiles.push(f);
      else leftFiles.push(f);
    }

    // Balance hemispheres if project is single-sided
    if (leftFiles.length === 0 && rightFiles.length > 3) {
      leftFiles.push(...rightFiles.splice(0, Math.floor(rightFiles.length / 2)));
    } else if (rightFiles.length === 0 && leftFiles.length > 3) {
      rightFiles.push(...leftFiles.splice(0, Math.floor(leftFiles.length / 2)));
    }

    // Spacious virtual world: 2200 x 1300 centered at (1100, 650)
    const CX = 1100;
    const CY = 650;
    const modNodes: ModuleNode[] = [];

    const placeHemisphere = (files: BrainFileNode[], side: 'left' | 'right') => {
      const sign = side === 'left' ? -1 : 1;
      const cols = Math.max(1, Math.min(3, Math.ceil(files.length / 5)));
      const perCol = Math.ceil(files.length / cols);

      files.forEach((f, idx) => {
        const col = Math.floor(idx / perCol);
        const row = idx % perCol;
        const colItems = Math.min(perCol, files.length - col * perCol);

        // Organic curved brain contour columns with generous spacing
        const baseColX = 240 + col * 270 * spread;
        const rowSpacing = (expandedModules.has(f.path) ? 230 : 138) * Math.min(1.5, spread);
        const totalColHeight = (colItems - 1) * rowSpacing;
        const y = CY - totalColHeight / 2 + row * rowSpacing;

        // Gentle brain-arch curve outward in middle rows
        const normY = colItems > 1 ? (row / (colItems - 1)) * 2 - 1 : 0;
        const archPush = (1 - normY * normY) * 65 * spread;
        const baseX = CX + sign * (baseColX + archPush);

        const off = nodeOffsets[f.path] ?? { dx: 0, dy: 0 };
        const parts = f.path.split('/');
        const shortName = parts[parts.length - 1] || f.path;
        const folder = parts.slice(0, -1).join('/') || 'root';

        const primarySym = f.symbols[0];
        const color = primarySym ? KIND_COLORS[primarySym.kind] : '#10b981';

        modNodes.push({
          kind: 'module',
          id: f.path,
          file: f,
          shortName,
          folder,
          hemisphere: side,
          x: baseX + off.dx,
          y: y + off.dy,
          expanded: expandedModules.has(f.path),
          color,
          symbolCount: f.symbols.length,
          connections: fileConnCount.get(f.path) ?? 0,
        });
      });
    };

    placeHemisphere(leftFiles, 'left');
    placeHemisphere(rightFiles, 'right');

    // Light repulsion pass between module cards so even expanded clusters have breathing room
    const minDistX = 250 * Math.max(0.95, spread * 0.85);
    const minDistY = 120 * Math.max(0.95, spread * 0.85);
    for (let iter = 0; iter < 12; iter++) {
      for (let i = 0; i < modNodes.length; i++) {
        for (let j = i + 1; j < modNodes.length; j++) {
          const a = modNodes[i];
          const b = modNodes[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const reqX = a.expanded || b.expanded ? minDistX * 1.35 : minDistX;
          const reqY = a.expanded || b.expanded ? minDistY * 1.45 : minDistY;
          if (Math.abs(dx) < reqX && Math.abs(dy) < reqY) {
            const pushY = (reqY - Math.abs(dy)) * 0.28 * (dy >= 0 ? 1 : -1);
            const pushX = (reqX - Math.abs(dx)) * 0.14 * (dx >= 0 ? 1 : -1);
            if (!nodeOffsets[a.id]) {
              a.x -= pushX;
              a.y -= pushY;
            }
            if (!nodeOffsets[b.id]) {
              b.x += pushX;
              b.y += pushY;
            }
          }
        }
      }
    }

    const modById = new Map(modNodes.map((m) => [m.id, m]));

    // Build expanded child symbol nodes orbiting neatly around their parent module
    const symNodes: SymbolNode[] = [];
    const symById = new Map<string, SymbolNode>();
    const edgeList: SynapticEdge[] = [];

    for (const mod of modNodes) {
      if (!mod.expanded) continue;
      const children = mod.file.symbols
        .filter((s) => {
          if (kindFilter !== 'all' && s.kind !== kindFilter) return false;
          if (q && !mod.file.path.toLowerCase().includes(q)) {
            return (
              s.name.toLowerCase().includes(q) || s.signature.toLowerCase().includes(q)
            );
          }
          return true;
        })
        .slice(0, 14);

      const count = children.length;
      const orbitRx = (155 + Math.min(75, count * 6)) * Math.min(1.4, spread * 0.95);
      const orbitRy = (92 + Math.min(70, count * 7)) * Math.min(1.4, spread * 0.95);

      children.forEach((sym, i) => {
        // Fan out cleanly outward from center so right-side nodes fan right & left-side fan left
        const startAngle = mod.hemisphere === 'left' ? Math.PI * 0.55 : -Math.PI * 0.45;
        const arc = Math.PI * 1.85;
        const angle = count === 1 ? (mod.hemisphere === 'left' ? Math.PI : 0) : startAngle + (i / count) * arc;
        const off = nodeOffsets[sym.id] ?? { dx: 0, dy: 0 };
        const sx = mod.x + Math.cos(angle) * orbitRx + off.dx;
        const sy = mod.y + Math.sin(angle) * orbitRy + off.dy;

        const deg = sym.calls.length + (incMap.get(sym.id)?.length ?? 0);
        const sNode: SymbolNode = {
          kind: 'symbol',
          id: sym.id,
          parentModuleId: mod.id,
          symbol: sym,
          x: sx,
          y: sy,
          color: KIND_COLORS[sym.kind] || '#10b981',
          degree: deg,
        };
        symNodes.push(sNode);
        symById.set(sym.id, sNode);

        // Parent -> Child synaptic tether
        edgeList.push({
          id: `tether:${mod.id}->${sym.id}`,
          fromX: mod.x,
          fromY: mod.y,
          toX: sx,
          toY: sy,
          fromId: mod.id,
          toId: sym.id,
          fromModuleId: mod.id,
          toModuleId: mod.id,
          crossHemisphere: false,
          isParentLink: true,
          weight: 1,
        });
      });
    }

    // Build inter-symbol & inter-module synaptic call pathways
    const aggModuleEdges = new Map<string, { from: ModuleNode; to: ModuleNode; weight: number }>();
    const seenSymEdge = new Set<string>();

    for (const sym of allSymbols) {
      const fromMod = modById.get(sym.filePath);
      if (!fromMod) continue;

      for (const calleeName of sym.calls) {
        const target = nameToSymbol.get(calleeName);
        if (!target || target.id === sym.id) continue;
        const toMod = modById.get(target.filePath);
        if (!toMod) continue;

        const fromSymNode = symById.get(sym.id);
        const toSymNode = symById.get(target.id);

        if (fromSymNode && toSymNode) {
          const key = `sym:${fromSymNode.id}->${toSymNode.id}`;
          if (!seenSymEdge.has(key)) {
            seenSymEdge.add(key);
            edgeList.push({
              id: key,
              fromX: fromSymNode.x,
              fromY: fromSymNode.y,
              toX: toSymNode.x,
              toY: toSymNode.y,
              fromId: fromSymNode.id,
              toId: toSymNode.id,
              fromModuleId: fromMod.id,
              toModuleId: toMod.id,
              crossHemisphere: fromMod.hemisphere !== toMod.hemisphere,
              weight: 2,
            });
          }
        } else if (fromMod.id !== toMod.id) {
          const key = `mod:${fromMod.id}->${toMod.id}`;
          const cur = aggModuleEdges.get(key) ?? { from: fromMod, to: toMod, weight: 0 };
          cur.weight += 1;
          aggModuleEdges.set(key, cur);
        }
      }
    }

    for (const [key, item] of aggModuleEdges.entries()) {
      edgeList.push({
        id: key,
        fromX: item.from.x,
        fromY: item.from.y,
        toX: item.to.x,
        toY: item.to.y,
        fromId: item.from.id,
        toId: item.to.id,
        fromModuleId: item.from.id,
        toModuleId: item.to.id,
        crossHemisphere: item.from.hemisphere !== item.to.hemisphere,
        weight: item.weight,
      });
    }

    return {
      modules: modNodes,
      symbols: symNodes,
      edges: edgeList,
      incomingMap: incMap,
      outgoingMap: outMap,
    };
  }, [brain, search, kindFilter, expandedModules, spread, nodeOffsets]);

  const focusId = hoveredId || selectedSymbolId || selectedModuleId;

  const connectedFocusSet = useMemo(() => {
    if (!focusId) return null;
    const set = new Set<string>([focusId]);
    for (const e of edges) {
      if (e.fromId === focusId || e.fromModuleId === focusId) {
        set.add(e.toId);
        set.add(e.toModuleId);
        set.add(e.fromId);
        set.add(e.fromModuleId);
      }
      if (e.toId === focusId || e.toModuleId === focusId) {
        set.add(e.fromId);
        set.add(e.fromModuleId);
        set.add(e.toId);
        set.add(e.toModuleId);
      }
    }
    return set;
  }, [focusId, edges]);

  const selectedSymbolNode = symbols.find((s) => s.id === selectedSymbolId) ?? null;
  const selectedModuleNode =
    !selectedSymbolNode && selectedModuleId
      ? modules.find((m) => m.id === selectedModuleId) ?? null
      : null;

  const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (nodeDragRef.current) {
      const scaleFactor = 1 / Math.max(0.35, zoom);
      const dx = nodeDragRef.current.origDx + (e.clientX - nodeDragRef.current.startX) * scaleFactor * 1.5;
      const dy = nodeDragRef.current.origDy + (e.clientY - nodeDragRef.current.startY) * scaleFactor * 1.5;
      const id = nodeDragRef.current.id;
      setNodeOffsets((prev) => ({ ...prev, [id]: { dx, dy } }));
      return;
    }
    if (panDragRef.current) {
      setPan({
        x: panDragRef.current.origX + (e.clientX - panDragRef.current.startX) * 1.35,
        y: panDragRef.current.origY + (e.clientY - panDragRef.current.startY) * 1.35,
      });
    }
  };

  const stopAllDrags = () => {
    panDragRef.current = null;
    nodeDragRef.current = null;
  };

  return (
    <div
      className={`${
        fullscreen
          ? 'fixed inset-0 z-50 bg-[#030807]'
          : 'relative h-full w-full bg-[#030807]'
      } overflow-hidden select-none flex flex-col`}
    >
      {/* Matrix Digital Rain Canvas */}
      <MatrixRainCanvas active={matrixFx} />

      {/* Cyber Grid + Radial Vignette */}
      <div
        className="absolute inset-0 pointer-events-none opacity-30"
        style={{
          backgroundImage:
            'linear-gradient(rgba(16,185,129,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(16,185,129,0.08) 1px, transparent 1px)',
          backgroundSize: '44px 44px',
        }}
      />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, rgba(16,185,129,0.08), rgba(6,182,212,0.04) 42%, rgba(2,6,5,0.88) 88%)',
        }}
      />

      {/* Sleek Top HUD Bar */}
      <div className="relative z-20 px-3 py-2 bg-[#040c0a]/85 backdrop-blur-md border-b border-emerald-500/20 flex flex-wrap items-center justify-between gap-2 shrink-0">
        {/* Left: Expand / Collapse + Spread Slider */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={expandAll}
            className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-200 text-[11px] font-medium flex items-center gap-1 transition"
            title="Expandir todos los módulos para ver sus funciones conectadas"
          >
            <Expand className="w-3 h-3" />
            Expandir Todo
          </button>
          <button
            type="button"
            onClick={collapseAll}
            className="px-2.5 py-1 rounded-lg bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 text-[11px] font-medium flex items-center gap-1 transition"
            title="Colapsar a vista limpia de módulos"
          >
            <Shrink className="w-3 h-3" />
            Colapsar
          </button>

          {/* Expansión / Spacing slider */}
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/50 border border-emerald-500/20 text-[10.5px] text-emerald-300/90">
            <span className="font-mono">Espaciado</span>
            <input
              type="range"
              min={0.85}
              max={2.2}
              step={0.05}
              value={spread}
              onChange={(e) => setSpread(Number(e.target.value))}
              className="w-20 accent-emerald-400 cursor-pointer"
            />
            <span className="font-mono text-emerald-200 w-8">{spread.toFixed(1)}x</span>
          </div>

          {/* Kind filter */}
          <select
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as 'all' | BrainSymbol['kind'])}
            className="bg-black/60 border border-emerald-500/25 rounded-lg px-2 py-1 text-[11px] font-mono text-emerald-200 outline-none"
          >
            <option value="all">Todos los tipos</option>
            <option value="function">Funciones</option>
            <option value="component">Componentes</option>
            <option value="class">Clases</option>
            <option value="hook">Hooks</option>
            <option value="ipc">IPC</option>
          </select>
        </div>

        {/* Right: Matrix Toggle, Zoom, Fullscreen */}
        <div className="flex items-center gap-1.5">
          <span className="hidden xl:inline text-[10.5px] font-mono text-emerald-400/70 mr-1">
            {modules.length} módulos · {symbols.length} neuronas visibles · {edges.length} sinapsis
          </span>

          <button
            type="button"
            onClick={() => setMatrixFx((v) => !v)}
            className={`px-2 py-1 rounded-lg text-[10.5px] font-mono flex items-center gap-1 border transition ${
              matrixFx
                ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                : 'bg-zinc-900 border-zinc-800 text-zinc-400'
            }`}
          >
            <Sparkles className="w-3 h-3" />
            Matrix
          </button>

          <div className="flex items-center gap-0.5 bg-black/60 border border-emerald-500/25 rounded-lg p-0.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.38, +(z - 0.14).toFixed(2)))}
              className="p-1 rounded hover:bg-emerald-500/20 text-emerald-300"
              title="Alejar"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="text-[10px] font-mono text-emerald-200 w-9 text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.4, +(z + 0.14).toFixed(2)))}
              className="p-1 rounded hover:bg-emerald-500/20 text-emerald-300"
              title="Acercar"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={resetCamera}
              className="p-1 rounded hover:bg-emerald-500/20 text-emerald-300"
              title="Recentrar cámara y posiciones"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setFullscreen((f) => !f)}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1 border transition ${
              fullscreen
                ? 'bg-rose-500/20 border-rose-500/40 text-rose-200'
                : 'bg-cyan-500/15 hover:bg-cyan-500/25 border-cyan-500/35 text-cyan-200'
            }`}
            title={fullscreen ? 'Salir de pantalla completa (Esc)' : 'Expandir grafo a pantalla completa'}
          >
            {fullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            {fullscreen ? 'Salir' : 'Pantalla Completa'}
          </button>
        </div>
      </div>

      {/* Main Expansive SVG Viewport */}
      <div className="relative flex-1 min-h-0">
        <svg
          ref={svgRef}
          viewBox="0 0 2200 1300"
          className="w-full h-full cursor-grab active:cursor-grabbing relative z-10"
          onMouseDown={(e) => {
            if (e.button !== 0) return;
            panDragRef.current = {
              startX: e.clientX,
              startY: e.clientY,
              origX: pan.x,
              origY: pan.y,
            };
          }}
          onMouseMove={handleSvgMouseMove}
          onMouseUp={stopAllDrags}
          onMouseLeave={stopAllDrags}
          onWheel={(e) => {
            const delta = e.deltaY < 0 ? 0.1 : -0.1;
            setZoom((z) => Math.min(2.5, Math.max(0.35, +(z + delta).toFixed(2))));
          }}
        >
          <defs>
            <filter id="brainGlow" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <g
            transform={`translate(${pan.x}, ${pan.y}) translate(1100, 650) scale(${zoom}) translate(-1100, -650)`}
          >
            {/* Spacious Dual-Hemisphere Brain Aura */}
            <g opacity="0.2" fill="none">
              <ellipse
                cx="620"
                cy="650"
                rx={420 * Math.min(1.4, spread * 0.9)}
                ry={520 * Math.min(1.3, spread * 0.9)}
                stroke="#10b981"
                strokeWidth="1.8"
                strokeDasharray="8 10"
              />
              <ellipse
                cx="1580"
                cy="650"
                rx={420 * Math.min(1.4, spread * 0.9)}
                ry={520 * Math.min(1.3, spread * 0.9)}
                stroke="#22d3ee"
                strokeWidth="1.8"
                strokeDasharray="8 10"
              />
              <line
                x1="1100"
                y1="100"
                x2="1100"
                y2="1200"
                stroke="#10b981"
                strokeWidth="1"
                strokeDasharray="4 12"
              />
            </g>

            {/* Hemisphere Headers */}
            <text
              x="620"
              y="92"
              textAnchor="middle"
              fill="rgba(52,211,153,0.55)"
              fontSize="18"
              fontFamily="monospace"
              fontWeight="700"
              letterSpacing="4"
            >
              HEMISFERIO LÓGICA · BACKEND / SERVICIOS
            </text>
            <text
              x="1580"
              y="92"
              textAnchor="middle"
              fill="rgba(34,211,238,0.55)"
              fontSize="18"
              fontFamily="monospace"
              fontWeight="700"
              letterSpacing="4"
            >
              HEMISFERIO UI · VISTAS / COMPONENTES
            </text>

            {/* Synaptic Edges */}
            {edges.map((edge) => {
              const isFocused = Boolean(
                focusId &&
                  (edge.fromId === focusId ||
                    edge.toId === focusId ||
                    edge.fromModuleId === focusId ||
                    edge.toModuleId === focusId)
              );
              const dimmed = Boolean(focusId && !isFocused);

              const mx = (edge.fromX + edge.toX) / 2;
              const curveLift = edge.isParentLink ? 10 : edge.crossHemisphere ? 90 : 34;
              const my = (edge.fromY + edge.toY) / 2 - curveLift;
              const d = `M ${edge.fromX} ${edge.fromY} Q ${mx} ${my} ${edge.toX} ${edge.toY}`;

              const stroke = edge.isParentLink
                ? 'rgba(52,211,153,0.45)'
                : isFocused
                  ? edge.fromId === focusId || edge.fromModuleId === focusId
                    ? '#34d399'
                    : '#f59e0b'
                  : edge.crossHemisphere
                    ? 'rgba(34,211,238,0.3)'
                    : 'rgba(16,185,129,0.22)';

              return (
                <path
                  key={edge.id}
                  d={d}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={
                    edge.isParentLink
                      ? 1.4
                      : isFocused
                        ? 3
                        : Math.min(2.6, 1.1 + edge.weight * 0.35)
                  }
                  opacity={dimmed ? 0.08 : 1}
                  strokeDasharray={isFocused && !edge.isParentLink ? '10 6' : edge.isParentLink ? '3 4' : undefined}
                  className={isFocused && !edge.isParentLink ? 'animate-synapse' : undefined}
                  filter={isFocused ? 'url(#brainGlow)' : undefined}
                />
              );
            })}

            {/* Module Cluster Cards (Expandable & Draggable!) */}
            {modules.map((mod) => {
              const isFocus = focusId === mod.id;
              const isConnected = !connectedFocusSet || connectedFocusSet.has(mod.id);
              const cardW = 196;
              const cardH = 54;

              return (
                <g
                  key={mod.id}
                  transform={`translate(${mod.x - cardW / 2}, ${mod.y - cardH / 2})`}
                  opacity={isConnected ? 1 : 0.18}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredId(mod.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    const cur = nodeOffsets[mod.id] ?? { dx: 0, dy: 0 };
                    nodeDragRef.current = {
                      id: mod.id,
                      startX: e.clientX,
                      startY: e.clientY,
                      origDx: cur.dx,
                      origDy: cur.dy,
                    };
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedSymbolId(null);
                    setSelectedModuleId(mod.id);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    toggleExpandModule(mod.id);
                  }}
                >
                  {/* Card Frame */}
                  <rect
                    width={cardW}
                    height={cardH}
                    rx="12"
                    fill={mod.expanded ? '#071c15' : '#05110e'}
                    stroke={isFocus || mod.expanded ? mod.color : 'rgba(16,185,129,0.38)'}
                    strokeWidth={isFocus ? 2.6 : mod.expanded ? 2 : 1.3}
                    filter={isFocus ? 'url(#brainGlow)' : undefined}
                  />

                  {/* Left color indicator bar */}
                  <rect x="0" y="8" width="4" height={cardH - 16} rx="2" fill={mod.color} />

                  {/* File Name */}
                  <text
                    x="14"
                    y="23"
                    fill="#ecfdf5"
                    fontSize="13"
                    fontWeight="700"
                    fontFamily="monospace"
                  >
                    {mod.shortName.length > 18 ? `${mod.shortName.slice(0, 17)}…` : mod.shortName}
                  </text>

                  {/* Folder + Symbol Count */}
                  <text
                    x="14"
                    y="41"
                    fill="rgba(110,231,183,0.68)"
                    fontSize="10.5"
                    fontFamily="monospace"
                  >
                    {mod.folder.length > 16 ? `…${mod.folder.slice(-14)}` : mod.folder} · {mod.symbolCount} fn
                  </text>

                  {/* Expand / Collapse Pill Button on Right Side of Card */}
                  <g
                    transform={`translate(${cardW - 30}, 14)`}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleExpandModule(mod.id);
                    }}
                  >
                    <rect
                      width="22"
                      height="22"
                      rx="6"
                      fill={mod.expanded ? 'rgba(16,185,129,0.28)' : 'rgba(255,255,255,0.06)'}
                      stroke={mod.expanded ? '#34d399' : 'rgba(110,231,183,0.35)'}
                      strokeWidth="1"
                    />
                    <text
                      x="11"
                      y="15.5"
                      textAnchor="middle"
                      fill="#ecfdf5"
                      fontSize="14"
                      fontWeight="700"
                      fontFamily="monospace"
                    >
                      {mod.expanded ? '−' : '+'}
                    </text>
                  </g>
                </g>
              );
            })}

            {/* Expanded Child Neuron Pills (Zero Overlapping Text — Dark Backing Pill!) */}
            {symbols.map((node) => {
              const isFocus = focusId === node.id;
              const isConnected = !connectedFocusSet || connectedFocusSet.has(node.id);
              const label =
                node.symbol.name.length > 20
                  ? `${node.symbol.name.slice(0, 18)}…`
                  : node.symbol.name;
              const pillW = Math.max(92, label.length * 7.8 + 26);
              const pillH = 26;

              return (
                <g
                  key={node.id}
                  transform={`translate(${node.x - pillW / 2}, ${node.y - pillH / 2})`}
                  opacity={isConnected ? 1 : 0.16}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredId(node.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    const cur = nodeOffsets[node.id] ?? { dx: 0, dy: 0 };
                    nodeDragRef.current = {
                      id: node.id,
                      startX: e.clientX,
                      startY: e.clientY,
                      origDx: cur.dx,
                      origDy: cur.dy,
                    };
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedModuleId(null);
                    setSelectedSymbolId(selectedSymbolId === node.id ? null : node.id);
                  }}
                >
                  <rect
                    width={pillW}
                    height={pillH}
                    rx="13"
                    fill="#04110c"
                    stroke={node.color}
                    strokeWidth={isFocus ? 2.4 : 1.3}
                    filter={isFocus ? 'url(#brainGlow)' : undefined}
                  />
                  <circle cx="12" cy="13" r="4" fill={node.color} />
                  <text
                    x="22"
                    y="16.5"
                    fill={isFocus ? '#ffffff' : '#d1fae5'}
                    fontSize="11.5"
                    fontWeight={isFocus ? '700' : '500'}
                    fontFamily="monospace"
                  >
                    {label}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>

        {/* Bottom Legend Bar */}
        <div className="absolute bottom-3 left-3 z-20 flex flex-wrap items-center gap-2.5 bg-[#040e0b]/90 backdrop-blur-md border border-emerald-500/25 rounded-xl px-3 py-1.5 text-[10.5px] font-mono text-emerald-300/85">
          {(['function', 'component', 'class', 'hook', 'ipc'] as const).map((k) => (
            <span key={k} className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: KIND_COLORS[k] }} />
              {KIND_LABELS[k]}
            </span>
          ))}
          <span className="text-emerald-500/65">
            · Clic en <strong>+ / −</strong> o doble clic para expandir módulo · Arrastra cualquier nodo
          </span>
        </div>

        {/* Floating Synapse Inspector for Selected Symbol */}
        {selectedSymbolNode && (
          <div className="absolute bottom-3 right-3 z-30 w-80 max-w-[92%] rounded-2xl border border-emerald-400/45 bg-[#04100c]/95 backdrop-blur-xl p-4 shadow-2xl shadow-emerald-950/70 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: selectedSymbolNode.color }}
                  />
                  <span className="text-xs font-bold font-mono text-emerald-100 truncate">
                    {selectedSymbolNode.symbol.name}
                  </span>
                </div>
                <div className="text-[10.5px] font-mono text-emerald-400/75 mt-0.5 truncate">
                  {selectedSymbolNode.symbol.filePath}:{selectedSymbolNode.symbol.line}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSymbolId(null)}
                className="text-emerald-400/60 hover:text-white p-0.5"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <pre className="text-[10.5px] font-mono text-emerald-200/90 bg-black/60 border border-emerald-500/20 rounded-lg p-2 overflow-x-auto whitespace-pre-wrap">
              {selectedSymbolNode.symbol.signature}
            </pre>

            <div className="grid grid-cols-2 gap-2 text-[10.5px]">
              <div className="bg-black/45 border border-emerald-500/15 rounded-lg p-2">
                <div className="text-amber-300 font-semibold mb-1">
                  Llamado por ({(incomingMap.get(selectedSymbolNode.id) ?? []).length})
                </div>
                <div className="space-y-0.5 max-h-24 overflow-y-auto font-mono text-zinc-300">
                  {(incomingMap.get(selectedSymbolNode.id) ?? []).slice(0, 8).map((s) => (
                    <div
                      key={s.id}
                      onClick={() => {
                        setExpandedModules((prev) => new Set(prev).add(s.filePath));
                        setSelectedSymbolId(s.id);
                      }}
                      className="truncate hover:text-amber-300 cursor-pointer"
                    >
                      ← {s.name}
                    </div>
                  ))}
                  {(incomingMap.get(selectedSymbolNode.id) ?? []).length === 0 && (
                    <div className="text-zinc-600">Nodo raíz</div>
                  )}
                </div>
              </div>

              <div className="bg-black/45 border border-emerald-500/15 rounded-lg p-2">
                <div className="text-emerald-300 font-semibold mb-1">
                  Llama a ({(outgoingMap.get(selectedSymbolNode.id) ?? []).length})
                </div>
                <div className="space-y-0.5 max-h-24 overflow-y-auto font-mono text-zinc-300">
                  {(outgoingMap.get(selectedSymbolNode.id) ?? []).slice(0, 8).map((s) => (
                    <div
                      key={s.id}
                      onClick={() => {
                        setExpandedModules((prev) => new Set(prev).add(s.filePath));
                        setSelectedSymbolId(s.id);
                      }}
                      className="truncate hover:text-emerald-300 cursor-pointer"
                    >
                      → {s.name}
                    </div>
                  ))}
                  {(outgoingMap.get(selectedSymbolNode.id) ?? []).length === 0 && (
                    <div className="text-zinc-600">Hoja terminal</div>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                window.dopeyes.openPathInExplorer(
                  `${workspaceDir}/${selectedSymbolNode.symbol.filePath}`
                )
              }
              className="w-full py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 text-[11px] font-medium flex items-center justify-center gap-1.5 transition"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Abrir archivo en Explorador
            </button>
          </div>
        )}

        {/* Floating Module Inspector when a Module Card is selected */}
        {selectedModuleNode && (
          <div className="absolute bottom-3 right-3 z-30 w-80 max-w-[92%] rounded-2xl border border-cyan-400/45 bg-[#04100c]/95 backdrop-blur-xl p-4 shadow-2xl space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold font-mono text-cyan-100 truncate flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  {selectedModuleNode.shortName}
                </div>
                <div className="text-[10.5px] font-mono text-emerald-400/75 truncate">
                  {selectedModuleNode.file.path} · {selectedModuleNode.file.lines} líneas
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedModuleId(null)}
                className="text-emerald-400/60 hover:text-white p-0.5"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-1 max-h-36 overflow-y-auto">
              {selectedModuleNode.file.symbols.map((s) => (
                <div
                  key={s.id}
                  onClick={() => {
                    if (!selectedModuleNode.expanded) toggleExpandModule(selectedModuleNode.id);
                    setSelectedModuleId(null);
                    setSelectedSymbolId(s.id);
                  }}
                  className="px-2 py-1 rounded-lg bg-black/45 hover:bg-emerald-500/15 border border-emerald-500/15 flex items-center justify-between text-[11px] font-mono cursor-pointer"
                >
                  <span className="text-emerald-100 truncate">{s.name}</span>
                  <span className="text-[9.5px] text-emerald-400/70 shrink-0">:{s.line}</span>
                </div>
              ))}
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => toggleExpandModule(selectedModuleNode.id)}
                className="flex-1 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 text-[11px] font-medium flex items-center justify-center gap-1"
              >
                {selectedModuleNode.expanded ? (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" />
                    Colapsar
                  </>
                ) : (
                  <>
                    <ChevronRight className="w-3.5 h-3.5" />
                    Expandir neuronas
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() =>
                  window.dopeyes.openPathInExplorer(`${workspaceDir}/${selectedModuleNode.file.path}`)
                }
                className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] flex items-center gap-1"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                Abrir
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
