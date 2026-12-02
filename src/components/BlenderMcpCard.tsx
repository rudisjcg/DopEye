import React, { useEffect, useState } from 'react';
import {
  Box,
  CheckCircle2,
  Code2,
  Download,
  Layers,
  Loader2,
  Play,
  PlugZap,
  RefreshCw,
  Save,
  Sliders,
  Sparkles,
  AlertCircle,
} from 'lucide-react';
import type { BlenderMcpStatus } from '@shared/types';

interface BlenderMcpCardProps {
  status: BlenderMcpStatus;
  onStatusChange: (next: BlenderMcpStatus) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function BlenderMcpCard({ status, onStatusChange, onNotify }: BlenderMcpCardProps) {
  const [host, setHost] = useState(status.host || '127.0.0.1');
  const [port, setPort] = useState(String(status.port || 9876));
  const [mcpCommand, setMcpCommand] = useState(status.mcpCommand || 'uvx');
  const [mcpArgsText, setMcpArgsText] = useState((status.mcpArgs || ['blender-mcp']).join(' '));
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncDetails, setSyncDetails] = useState<string[]>([]);
  const [showConfig, setShowConfig] = useState(false);
  const [showConsole, setShowConsole] = useState(false);
  const [bpyCode, setBpyCode] = useState(
    'import bpy\nprint("Escena:", bpy.context.scene.name, "| Objetos:", [o.name for o in bpy.context.scene.objects])'
  );
  const [execOutput, setExecOutput] = useState<string | null>(null);
  const [runningBpy, setRunningBpy] = useState(false);

  useEffect(() => {
    setHost(status.host);
    setPort(String(status.port));
    setMcpCommand(status.mcpCommand);
    setMcpArgsText(status.mcpArgs.join(' '));
  }, [status.host, status.port, status.mcpCommand, status.mcpArgs]);

  const handleToggleEnabled = async () => {
    setBusy(true);
    try {
      const next = await window.dopeyes.updateBlenderConfig({ enabled: !status.enabled });
      onStatusChange(next);
      onNotify(
        next.enabled
          ? next.connected
            ? `Túnel Blender MCP activado y conectado (${next.host}:${next.port}).`
            : `Túnel Blender MCP activado. Abre Blender e inicia el addon en puerto ${next.port}.`
          : 'Túnel Blender MCP pausado para los agentes.',
        next.enabled && next.connected ? 'success' : 'info'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAutoExec = async () => {
    setBusy(true);
    try {
      const next = await window.dopeyes.updateBlenderConfig({
        autoExecuteBlocks: !status.autoExecuteBlocks,
      });
      onStatusChange(next);
    } finally {
      setBusy(false);
    }
  };

  const handleTest = async () => {
    setBusy(true);
    try {
      const next = await window.dopeyes.testBlenderConnection();
      onStatusChange(next);
      onNotify(
        next.connected
          ? `Conectado a Blender (${next.scene?.objectCount ?? 0} objetos en escena).`
          : next.error || 'No se pudo conectar con Blender.',
        next.connected ? 'success' : 'error'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSaveConfig = async () => {
    const parsedPort = Number(port);
    if (!Number.isFinite(parsedPort) || parsedPort < 1024 || parsedPort > 65535) {
      onNotify('Puerto inválido (usa un número entre 1024 y 65535).', 'error');
      return;
    }
    const parsedArgs = mcpArgsText
      .split(/\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    setBusy(true);
    try {
      const next = await window.dopeyes.updateBlenderConfig({
        host: host.trim() || '127.0.0.1',
        port: parsedPort,
        mcpCommand: mcpCommand.trim() || 'uvx',
        mcpArgs: parsedArgs.length ? parsedArgs : ['blender-mcp'],
      });
      onStatusChange(next);
      onNotify(
        next.connected
          ? `Configuración Blender MCP guardada y conectada (${next.host}:${next.port}).`
          : 'Configuración Blender MCP guardada.',
        next.connected ? 'success' : 'info'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSyncClis = async () => {
    setSyncing(true);
    try {
      const res = await window.dopeyes.syncBlenderMcpToClis();
      onStatusChange(res.status);
      setSyncDetails(res.details);
      onNotify(res.message, res.ok ? 'success' : 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error sincronizando MCP', 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handleExportAddon = async () => {
    try {
      const res = await window.dopeyes.exportBlenderAddon();
      onNotify(res.message, res.ok ? 'success' : 'error');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo exportar el addon', 'error');
    }
  };

  const handleRunBpy = async () => {
    if (!bpyCode.trim()) return;
    setRunningBpy(true);
    setExecOutput(null);
    try {
      const res = await window.dopeyes.executeBlenderPython(bpyCode);
      if (res.ok) {
        setExecOutput(res.output);
        if (res.scene) {
          onStatusChange({ ...status, connected: true, scene: res.scene, error: undefined });
        }
        onNotify('Script Python ejecutado en Blender.', 'success');
      } else {
        setExecOutput(`ERROR: ${res.error || 'Error ejecutando script'}`);
        onNotify(res.error || 'Error ejecutando script en Blender', 'error');
      }
    } finally {
      setRunningBpy(false);
    }
  };

  return (
    <div
      className={`rounded-2xl border p-5 bg-[#121620] space-y-4 transition ${
        status.connected
          ? 'border-orange-500/45 shadow-lg shadow-orange-500/5'
          : status.enabled
            ? 'border-amber-500/35'
            : 'border-zinc-800/90'
      }`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center border border-orange-500/30 bg-orange-500/10 text-orange-400 shrink-0">
            <Box className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-bold text-white">Túnel Blender MCP (Edición 3D en Vivo)</h2>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-orange-500/15 border border-orange-500/30 text-orange-300">
                MCP · {status.host}:{status.port}
              </span>
            </div>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              Conecta Blender mediante MCP + socket local para que Claude, Codex y Antigravity editen escenas 3D directamente.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full border ${
              status.connected
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                : 'bg-zinc-800/80 text-zinc-400 border-zinc-700'
            }`}
          >
            {status.connected ? (
              <CheckCircle2 className="w-3.5 h-3.5" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5" />
            )}
            {status.connected
              ? `Conectado (${status.scene?.objectCount ?? 0} obj)`
              : 'Blender desconectado'}
          </span>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleTest()}
            className="px-2.5 py-1.5 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-xs text-zinc-200 flex items-center gap-1.5 transition"
            title="Probar conexión TCP con Blender"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin text-orange-400' : ''}`} />
            Probar
          </button>
        </div>
      </div>

      {/* Main Toggles & Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleToggleEnabled()}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border flex items-center gap-1.5 transition ${
              status.enabled
                ? 'bg-orange-500/20 border-orange-500/45 text-orange-200'
                : 'bg-zinc-900 border-zinc-700 text-zinc-300 hover:text-white'
            }`}
          >
            <PlugZap className="w-3.5 h-3.5" />
            {status.enabled ? 'Túnel Agentes: ACTIVO' : 'Activar Túnel para Agentes'}
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleToggleAutoExec()}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border flex items-center gap-1.5 transition ${
              status.autoExecuteBlocks
                ? 'bg-indigo-500/15 border-indigo-500/35 text-indigo-200'
                : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
            }`}
            title="Ejecutar automáticamente bloques ```blender-python``` emitidos por agentes en modo API"
          >
            <Sparkles className="w-3 h-3" />
            Auto-ejecutar bpy: {status.autoExecuteBlocks ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleSyncClis()}
            className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-[11px] font-semibold flex items-center gap-1.5 transition"
            title="Registra el servidor MCP 'blender' en Claude Code CLI y Codex CLI"
          >
            {syncing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PlugZap className="w-3.5 h-3.5" />}
            Sincronizar MCP (Claude / Codex)
          </button>

          <button
            type="button"
            onClick={() => void handleExportAddon()}
            className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 text-[11px] font-medium flex items-center gap-1.5 transition"
            title="Genera el addon dopeyes_blender_bridge.py listo para instalar en Blender"
          >
            <Download className="w-3.5 h-3.5 text-orange-400" />
            Addon Blender (.py)
          </button>

          <button
            type="button"
            onClick={() => setShowConfig((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium flex items-center gap-1 transition ${
              showConfig
                ? 'bg-zinc-800 border-zinc-600 text-white'
                : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Sliders className="w-3 h-3" />
            Configurar
          </button>

          <button
            type="button"
            onClick={() => setShowConsole((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium flex items-center gap-1 transition ${
              showConsole
                ? 'bg-orange-500/15 border-orange-500/40 text-orange-200'
                : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Code2 className="w-3 h-3" />
            Consola bpy
          </button>
        </div>
      </div>

      {/* Status / Error / Sync Feedback */}
      {!status.connected && status.error && (
        <div className="rounded-lg px-3 py-2 text-[11px] bg-amber-500/5 border border-amber-500/20 text-amber-200/90">
          {status.error}
        </div>
      )}

      {syncDetails.length > 0 && (
        <div className="rounded-lg px-3 py-2 text-[11px] bg-indigo-500/10 border border-indigo-500/25 text-indigo-200 space-y-0.5">
          {syncDetails.map((line, i) => (
            <div key={i}>• {line}</div>
          ))}
        </div>
      )}

      {/* Live Blender Scene Inspector when connected */}
      {status.connected && status.scene && (
        <div className="rounded-xl bg-zinc-950/80 border border-emerald-500/20 p-3 space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-emerald-300 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5" />
              Escena en vivo: {status.scene.name || 'Scene'} ({status.scene.objectCount} objetos)
            </span>
            {status.scene.activeObject && (
              <span className="text-[10px] font-mono text-zinc-400">
                Activo: {status.scene.activeObject}
              </span>
            )}
          </div>
          {status.scene.objects.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {status.scene.objects.slice(0, 18).map((obj, idx) => (
                <span
                  key={`${obj.name}-${idx}`}
                  className="text-[10.5px] font-mono px-2 py-0.5 rounded-md bg-zinc-900 border border-zinc-800 text-zinc-200"
                >
                  {obj.name}
                  {obj.type ? <span className="text-zinc-500 ml-1">[{obj.type}]</span> : null}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Collapsible Config Editor */}
      {showConfig && (
        <div className="rounded-xl bg-zinc-950/90 border border-zinc-800 p-3 space-y-2.5">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
            <div>
              <label className="text-[10px] uppercase tracking-wider text-zinc-500 block mb-1">
                Host TCP Blender
              </label>
              <input
                value={host}
                onChange={(e) => setHost(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-100 outline-none focus:border-orange-500"
              />
            </div>
            <div>
              <label className="text-[10px] uppercase tracking-wider text-zinc-500 block mb-1">
                Puerto TCP
              </label>
              <input
                value={port}
                onChange={(e) => setPort(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-100 outline-none focus:border-orange-500"
              />
            </div>
            <div>
              <label className="text-[10px] uppercase tracking-wider text-zinc-500 block mb-1">
                Comando MCP
              </label>
              <input
                value={mcpCommand}
                onChange={(e) => setMcpCommand(e.target.value)}
                placeholder="uvx"
                className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-100 outline-none focus:border-orange-500"
              />
            </div>
            <div>
              <label className="text-[10px] uppercase tracking-wider text-zinc-500 block mb-1">
                Argumentos MCP
              </label>
              <input
                value={mcpArgsText}
                onChange={(e) => setMcpArgsText(e.target.value)}
                placeholder="blender-mcp"
                className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-100 outline-none focus:border-orange-500"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-zinc-500">
            <span className="font-mono truncate">
              Runtime `{status.mcpCommand}`: {status.uvxInstalled ? 'detectado ✓' : 'no encontrado en PATH'} · Config: {status.mcpConfigPath}
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSaveConfig()}
              className="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              Guardar y Probar
            </button>
          </div>
        </div>
      )}

      {/* Collapsible Quick bpy Console */}
      {showConsole && (
        <div className="rounded-xl bg-zinc-950/90 border border-zinc-800 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-zinc-300">
              Ejecutar script Python (`bpy`) directo en Blender
            </span>
            <button
              type="button"
              disabled={runningBpy}
              onClick={() => void handleRunBpy()}
              className="px-2.5 py-1 rounded-lg bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white text-[11px] font-semibold flex items-center gap-1"
            >
              {runningBpy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
              Ejecutar en Blender
            </button>
          </div>
          <textarea
            rows={3}
            value={bpyCode}
            onChange={(e) => setBpyCode(e.target.value)}
            className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-[11px] font-mono text-orange-100 outline-none focus:border-orange-500 resize-y"
          />
          {execOutput !== null && (
            <pre className="p-2.5 rounded-lg bg-black/70 border border-zinc-800 text-[10.5px] font-mono text-zinc-200 whitespace-pre-wrap max-h-36 overflow-y-auto">
              {execOutput}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
