import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  KeyRound,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Trash2,
  AlertCircle,
} from 'lucide-react';
import type {
  AuthMode,
  BlenderMcpStatus,
  EffortLevel,
  ProviderConfig,
  ProviderId,
  ProviderStatus,
  ProviderUsageSummary,
  UsageLimitsUpdate,
} from '@shared/types';
import { PROVIDER_ORDER, PROVIDERS_META } from '@shared/providers-meta';
import { ProviderIcon } from '../components/ProviderBadge';
import { ModelSelector } from '../components/ModelSelector';
import { EffortSelector } from '../components/EffortSelector';
import { UsageCardDetailed } from '../components/UsagePanel';
import { BlenderMcpCard } from '../components/BlenderMcpCard';

interface ConnectionsViewProps {
  configs: Record<ProviderId, ProviderConfig>;
  statuses: Record<ProviderId, ProviderStatus>;
  usage: Record<ProviderId, ProviderUsageSummary>;
  blender: BlenderMcpStatus;
  encryptionAvailable: boolean;
  onConfigUpdated: (id: ProviderId, config: ProviderConfig, status: ProviderStatus) => void;
  onBlenderUpdated: (next: BlenderMcpStatus) => void;
  onUpdateUsageLimits: (payload: UsageLimitsUpdate) => Promise<void>;
  onResetUsageLedger: (provider: ProviderId) => Promise<void>;
  onRefreshStatuses: (id?: ProviderId) => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function ConnectionsView({
  configs,
  statuses,
  usage,
  blender,
  encryptionAvailable,
  onConfigUpdated,
  onBlenderUpdated,
  onUpdateUsageLimits,
  onResetUsageLedger,
  onRefreshStatuses,
  onNotify,
}: ConnectionsViewProps) {
  const [apiInputs, setApiInputs] = useState<Partial<Record<ProviderId, string>>>({});
  const [customModelInputs, setCustomModelInputs] = useState<Partial<Record<ProviderId, string>>>({});
  const [busyId, setBusyId] = useState<ProviderId | null>(null);

  const handleModeChange = async (id: ProviderId, mode: AuthMode) => {
    setBusyId(id);
    try {
      const res = await window.dopeyes.updateProviderConfig({ id, mode });
      onConfigUpdated(id, res.config, res.status);
    } finally {
      setBusyId(null);
    }
  };

  const handleModelChange = async (id: ProviderId, model: string) => {
    setBusyId(id);
    try {
      const res = await window.dopeyes.updateProviderConfig({ id, model });
      onConfigUpdated(id, res.config, res.status);
      onNotify(`Modelo actualizado para ${PROVIDERS_META[id].name}`, 'success');
    } finally {
      setBusyId(null);
    }
  };

  const handleEffortChange = async (id: ProviderId, effort: EffortLevel) => {
    setBusyId(id);
    try {
      const res = await window.dopeyes.updateProviderConfig({ id, effort });
      onConfigUpdated(id, res.config, res.status);
      onNotify(`Effort de ${PROVIDERS_META[id].name}: ${effort}`, 'success');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveApiKey = async (id: ProviderId) => {
    const key = apiInputs[id]?.trim();
    if (!key) {
      onNotify('Ingresa una API Key antes de guardar.', 'error');
      return;
    }
    setBusyId(id);
    try {
      const res = await window.dopeyes.updateProviderConfig({
        id,
        mode: 'api',
        apiKey: key,
      });
      onConfigUpdated(id, res.config, res.status);
      setApiInputs((prev) => ({ ...prev, [id]: '' }));
      onNotify(
        res.status.connected
          ? `${PROVIDERS_META[id].name} conectado y verificado.`
          : `API Key guardada, pero la verificación reportó: ${res.status.error || 'Error'}`,
        res.status.connected ? 'success' : 'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleClearApiKey = async (id: ProviderId) => {
    setBusyId(id);
    try {
      const res = await window.dopeyes.updateProviderConfig({ id, clearApiKey: true });
      onConfigUpdated(id, res.config, res.status);
      onNotify(`API Key eliminada para ${PROVIDERS_META[id].name}`, 'info');
    } finally {
      setBusyId(null);
    }
  };

  const handleOAuthLogin = async (id: ProviderId) => {
    setBusyId(id);
    try {
      const res = await window.dopeyes.startOAuthLogin(id);
      onNotify(res.message, res.ok ? 'info' : 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleLogoutCli = async (id: ProviderId) => {
    setBusyId(id);
    try {
      const res = await window.dopeyes.logoutCli(id);
      await onRefreshStatuses(id);
      onNotify(res.message, res.ok ? 'info' : 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleInstallCli = async (id: ProviderId) => {
    setBusyId(id);
    try {
      const res = await window.dopeyes.installCli(id);
      onNotify(res.message, res.ok ? 'info' : 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="h-full overflow-y-auto p-6 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white">Conexiones y Autorización Local</h1>
          <p className="text-xs text-zinc-400 mt-1">
            Conecta tus suscripciones mediante CLIs oficiales (OAuth) o API Keys cifradas localmente.
            Ninguna credencial sale de tu PC.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onRefreshStatuses()}
          className="px-3.5 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-medium text-zinc-100 flex items-center gap-2 transition"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Verificar todas
        </button>
      </div>

      {/* 3-Layer Local Security Shield Banner */}
      <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            Escudo de Seguridad Local — 3 Capas Activas ({encryptionAvailable ? 'Windows DPAPI' : 'Local'})
          </div>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
            ZERO CLOUD
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-[11px] text-zinc-300">
          <div className="rounded-lg bg-zinc-950/70 border border-emerald-500/20 px-3 py-2">
            <div className="font-semibold text-emerald-200">1. Cifrado Total en Disco</div>
            <div className="text-zinc-400 mt-0.5">
              <code>vault.enc</code>, <code>store.enc</code>, <code>usage-ledger.enc</code> y{' '}
              <code>extensions.enc</code> cifrados con Windows DPAPI.
            </div>
          </div>
          <div className="rounded-lg bg-zinc-950/70 border border-emerald-500/20 px-3 py-2">
            <div className="font-semibold text-emerald-200">2. Protección Git & Archivos</div>
            <div className="text-zinc-400 mt-0.5">
              Añade <code>.dopeyes/</code> automáticamente a <code>.gitignore</code> y excluye{' '}
              <code>.env</code>, <code>.pem</code>, <code>.key</code> del Cerebro.
            </div>
          </div>
          <div className="rounded-lg bg-zinc-950/70 border border-emerald-500/20 px-3 py-2">
            <div className="font-semibold text-emerald-200">3. Filtro Anti-Secretos</div>
            <div className="text-zinc-400 mt-0.5">
              Redacta automáticamente API keys, tokens, JWTs, contraseñas DB y llaves privadas antes de
              enviar contexto a cualquier IA.
            </div>
          </div>
        </div>
      </div>

      {/* Blender MCP Live Tunnel Card */}
      <BlenderMcpCard
        status={blender}
        onStatusChange={onBlenderUpdated}
        onNotify={onNotify}
      />

      {/* Provider Cards Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {PROVIDER_ORDER.map((id) => {
          const meta = PROVIDERS_META[id];
          const cfg = configs[id];
          const st = statuses[id];
          const isBusy = busyId === id;
          const connected = Boolean(st?.connected);

          return (
            <div
              key={id}
              className={`rounded-2xl border p-5 bg-[#121620] flex flex-col gap-4 transition ${
                connected ? 'border-emerald-500/30' : 'border-zinc-800/90'
              }`}
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center border border-zinc-800 bg-zinc-900"
                    style={{ color: meta.accentHex }}
                  >
                    <ProviderIcon id={id} className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-bold text-white">{meta.name}</h2>
                      <span className="text-[10px] text-zinc-500">{meta.vendor}</span>
                    </div>
                    <p className="text-[11px] text-zinc-400">{meta.tagline}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full border ${
                      connected
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : 'bg-zinc-800/80 text-zinc-400 border-zinc-700'
                    }`}
                  >
                    {connected ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <AlertCircle className="w-3.5 h-3.5" />
                    )}
                    {connected ? 'Conectado' : 'Pendiente'}
                  </span>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onRefreshStatuses(id)}
                    className="p-1.5 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white transition"
                    title="Probar conexión"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              {/* Status details */}
              {(st?.accountLabel || st?.quotaLabel || st?.error) && (
                <div
                  className={`rounded-lg px-3 py-2 text-xs border ${
                    connected
                      ? 'bg-emerald-500/5 border-emerald-500/20 text-emerald-200'
                      : 'bg-amber-500/5 border-amber-500/20 text-amber-200/90'
                  }`}
                >
                  {st?.accountLabel && (
                    <div className="font-medium flex items-center justify-between gap-2">
                      <span>{st.accountLabel}</span>
                      {st.cliVersion && cfg.mode === 'cli' && (
                        <span className="text-[10px] font-mono text-zinc-400">{st.cliVersion}</span>
                      )}
                    </div>
                  )}
                  {st?.quotaLabel && (
                    <div className="text-[11px] text-emerald-300/90 mt-0.5">{st.quotaLabel}</div>
                  )}
                  {!connected && st?.error && <div className="text-[11px]">{st.error}</div>}
                </div>
              )}

              {/* Auth Mode Toggle (if supports both CLI and API) */}
              {meta.supportsCli && meta.supportsApi && (
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-zinc-900 border border-zinc-800">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleModeChange(id, 'cli')}
                    className={`py-1.5 px-2.5 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition ${
                      cfg.mode === 'cli'
                        ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-500/40'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <Terminal className="w-3.5 h-3.5" />
                    Suscripción (CLI OAuth)
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleModeChange(id, 'api')}
                    className={`py-1.5 px-2.5 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition ${
                      cfg.mode === 'api'
                        ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-500/40'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    API Key
                  </button>
                </div>
              )}

              {/* CLI OAuth Controls */}
              {cfg.mode === 'cli' && meta.supportsCli && (
                <div className="space-y-3">
                  <div className="text-[11px] text-zinc-400 flex items-center justify-between gap-2">
                    <span>{meta.cliInstallHint}</span>
                    {st?.cliInstalled ? (
                      <span className="text-emerald-400 font-mono text-[10px] shrink-0">
                        CLI detectado
                      </span>
                    ) : (
                      <span className="text-zinc-500 font-mono text-[10px] shrink-0">
                        CLI no encontrado
                      </span>
                    )}
                  </div>

                  {st?.cliPath && (
                    <div className="text-[10px] font-mono text-zinc-500 bg-zinc-900/70 px-2.5 py-1.5 rounded border border-zinc-800/80 truncate">
                      {st.cliPath}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    {st?.cliInstalled ? (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleOAuthLogin(id)}
                          className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium flex items-center gap-1.5 transition"
                        >
                          <LogIn className="w-3.5 h-3.5" />
                          {st.cliLoggedIn ? 'Re-autenticar (OAuth)' : 'Iniciar sesión (OAuth)'}
                        </button>
                        {st.cliLoggedIn && id !== 'antigravity' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleLogoutCli(id)}
                            className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium flex items-center gap-1.5 transition"
                          >
                            <LogOut className="w-3.5 h-3.5" />
                            Cerrar sesión
                          </button>
                        )}
                      </>
                    ) : meta.cliInstallCmd ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleInstallCli(id)}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium flex items-center gap-1.5 transition"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Instalar {meta.name} CLI
                      </button>
                    ) : null}
                  </div>
                </div>
              )}

              {/* API Key Controls */}
              {cfg.mode === 'api' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-zinc-400">
                      {cfg.hasApiKey
                        ? `Key guardada: ${cfg.apiKeyPreview}`
                        : 'Sin API Key almacenada'}
                    </span>
                    <button
                      type="button"
                      onClick={() => window.dopeyes.openExternalUrl(meta.apiKeyUrl)}
                      className="text-indigo-400 hover:text-indigo-300 flex items-center gap-1"
                    >
                      Obtener Key
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={apiInputs[id] ?? ''}
                      onChange={(e) =>
                        setApiInputs((prev) => ({ ...prev, [id]: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleSaveApiKey(id);
                      }}
                      placeholder={
                        cfg.hasApiKey ? 'Reemplazar API Key...' : meta.apiKeyPlaceholder
                      }
                      className="flex-1 bg-zinc-950 border border-zinc-800 focus:border-indigo-500 rounded-lg px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 outline-none font-mono"
                    />
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleSaveApiKey(id)}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium transition shrink-0"
                    >
                      Guardar y Probar
                    </button>
                    {cfg.hasApiKey && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleClearApiKey(id)}
                        className="p-2 rounded-lg bg-zinc-900 hover:bg-rose-500/20 border border-zinc-800 hover:border-rose-500/40 text-zinc-400 hover:text-rose-300 transition"
                        title="Eliminar API Key"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Default Model Selector + Live Sync + Custom Model */}
              <div className="pt-2 border-t border-zinc-800/70 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] text-zinc-400 shrink-0">Modelo activo</label>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <ModelSelector
                      provider={id}
                      config={cfg}
                      value={cfg.model}
                      onChange={(m) => void handleModelChange(id, m)}
                      className="max-w-[235px]"
                    />
                    {id !== 'tripo' && (cfg.hasApiKey || id === 'local') && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setBusyId(id);
                          try {
                            const res = await window.dopeyes.syncProviderModels(id);
                            if (id === 'local') {
                              await onRefreshStatuses('local');
                            }
                            onConfigUpdated(id, res.config, st);
                            onNotify(res.message, res.models.length > 0 ? 'success' : 'info');
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="px-2 py-1 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-[10.5px] text-indigo-200 flex items-center gap-1 shrink-0"
                        title={
                          id === 'local'
                            ? 'Detectar modelos corriendo en Ollama / LM Studio'
                            : 'Descargar el catálogo real de modelos activos desde tu cuenta API'
                        }
                      >
                        <RefreshCw className={`w-3 h-3 ${isBusy ? 'animate-spin' : ''}`} />
                        {id === 'local' ? 'Detectar Ollama' : 'Sync Live'}
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={customModelInputs[id] ?? ''}
                    onChange={(e) =>
                      setCustomModelInputs((prev) => ({ ...prev, [id]: e.target.value }))
                    }
                    placeholder="Añadir ID de modelo custom..."
                    className="flex-1 bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1 text-[11px] font-mono text-zinc-300 outline-none focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={async () => {
                      const val = customModelInputs[id]?.trim();
                      if (!val) return;
                      const nextCustom = Array.from(new Set([...(cfg.customModels ?? []), val]));
                      const res = await window.dopeyes.updateProviderConfig({
                        id,
                        model: val,
                        customModels: nextCustom,
                      });
                      onConfigUpdated(id, res.config, res.status);
                      setCustomModelInputs((prev) => ({ ...prev, [id]: '' }));
                      onNotify(`Modelo custom "${val}" añadido y seleccionado.`, 'success');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-200"
                  >
                    + Modelo
                  </button>
                </div>

                {/* Default Reasoning Effort for LLM Providers */}
                {(id === 'claude' || id === 'antigravity' || id === 'codex' || id === 'local') && (
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <label className="text-[11px] text-zinc-400 shrink-0">Effort por defecto</label>
                    <EffortSelector
                      value={cfg.effort || 'medium'}
                      onChange={(e) => void handleEffortChange(id, e)}
                      compact
                    />
                  </div>
                )}
              </div>

              {/* 5-Hour & Weekly Usage Left Tracker */}
              <UsageCardDetailed
                provider={id}
                usage={usage[id]}
                onUpdateLimits={onUpdateUsageLimits}
                onResetLedger={onResetUsageLedger}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
