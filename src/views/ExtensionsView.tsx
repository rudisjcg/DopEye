import React, { useEffect, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Download,
  ExternalLink,
  FileCode2,
  FolderOpen,
  Github,
  Link2,
  Loader2,
  Plus,
  Puzzle,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Store,
  Terminal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  AddonPlugin,
  ExtensionsState,
  MarketplaceItem,
  MarketplaceLinkAnalysis,
  MarketplaceSource,
  ProviderConfig,
  ProviderId,
  RestrictionRule,
  SkillItem,
  SubAgentTemplate,
} from '@shared/types';
import { PROVIDER_ORDER, PROVIDERS_META } from '@shared/providers-meta';
import { ModelSelector } from '../components/ModelSelector';
import { ProviderBadge } from '../components/ProviderBadge';

interface ExtensionsViewProps {
  extensions: ExtensionsState;
  configs: Record<ProviderId, ProviderConfig>;
  workspaceDir: string;
  onExtensionsUpdated: (next: ExtensionsState) => void;
  onOpenTerminal: () => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

interface InspectedGuide {
  installCommands: string[];
  skillInstruction: string;
  readmeExcerpt: string;
  safetyLevel: 'safe' | 'review' | 'caution';
  safetyNotes: string[];
}

export function ExtensionsView({
  extensions,
  configs,
  workspaceDir,
  onExtensionsUpdated,
  onOpenTerminal,
  onNotify,
}: ExtensionsViewProps) {
  const [tab, setTab] = useState<'marketplace' | 'skills' | 'plugins' | 'restrictions' | 'subagents'>(
    'marketplace'
  );

  // Marketplace state
  const [mktSource, setMktSource] = useState<MarketplaceSource | 'all'>('all');
  const [mktQuery, setMktQuery] = useState('');
  const [mktItems, setMktItems] = useState<MarketplaceItem[]>([]);
  const [mktLoading, setMktLoading] = useState(false);
  const [githubFallbackUsed, setGithubFallbackUsed] = useState(false);
  const [inspectedMap, setInspectedMap] = useState<Record<string, InspectedGuide>>({});
  const [inspectingId, setInspectingId] = useState<string | null>(null);
  const [installingId, setInstallingId] = useState<string | null>(null);
  const [linkAnalysis, setLinkAnalysis] = useState<MarketplaceLinkAnalysis | null>(null);
  const [selectedActionIds, setSelectedActionIds] = useState<string[]>([]);
  const [installingLink, setInstallingLink] = useState(false);

  const isUrlQuery = /^(?:https?:\/\/|(?:www\.)?(?:github\.com|raw\.githubusercontent\.com|npmjs\.com|pypi\.org)\/)/i.test(
    mktQuery.trim()
  );

  // New Skill / Plugin / Restriction / Sub-Agent forms
  const [skillName, setSkillName] = useState('');
  const [skillDesc, setSkillDesc] = useState('');
  const [skillInstruction, setSkillInstruction] = useState('');
  const [skillCategory, setSkillCategory] = useState<SkillItem['category']>('custom');

  const [pluginName, setPluginName] = useState('');
  const [pluginDesc, setPluginDesc] = useState('');
  const [pluginHook, setPluginHook] = useState('');
  const [pluginKind, setPluginKind] = useState<'plugin' | 'addon'>('plugin');

  const [ruleName, setRuleName] = useState('');
  const [ruleDesc, setRuleDesc] = useState('');
  const [rulePrompt, setRulePrompt] = useState('');
  const [ruleSeverity, setRuleSeverity] = useState<'hard' | 'warn'>('hard');

  const [subName, setSubName] = useState('');
  const [subRole, setSubRole] = useState('');
  const [subProvider, setSubProvider] = useState<ProviderId>('claude');
  const [subModel, setSubModel] = useState<string>(configs.claude?.model || 'claude-sonnet-5-5');
  const [subPrompt, setSubPrompt] = useState('');
  const [subUseBrain, setSubUseBrain] = useState(true);

  const runMarketplaceSearch = async (
    query = mktQuery,
    source: MarketplaceSource | 'all' = mktSource
  ) => {
    setMktLoading(true);
    try {
      const res = await window.dopeyes.searchMarketplace({ query, source });
      setMktItems(res.items);
      setGithubFallbackUsed(res.githubFallbackUsed);
      if (res.linkAnalysis) {
        setLinkAnalysis(res.linkAnalysis);
        setSelectedActionIds(
          res.linkAnalysis.whatWillInstall
            .filter((a) => a.enabledByDefault)
            .map((a) => a.id)
        );
      } else {
        setLinkAnalysis(null);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error buscando en Marketplace', 'error');
    } finally {
      setMktLoading(false);
    }
  };

  const toggleLinkAction = (actionId: string) => {
    setSelectedActionIds((prev) =>
      prev.includes(actionId) ? prev.filter((id) => id !== actionId) : [...prev, actionId]
    );
  };

  const handleInstallAnalyzedLink = async () => {
    if (!linkAnalysis) return;
    if (selectedActionIds.length === 0) {
      onNotify('Selecciona al menos un elemento de la lista antes de instalar.', 'error');
      return;
    }
    setInstallingLink(true);
    try {
      const res = await window.dopeyes.installAnalyzedLink({
        analysis: linkAnalysis,
        selectedActionIds,
        workspaceDir,
      });
      onExtensionsUpdated(res.extensions);
      if (res.executedCommands.length > 0) onOpenTerminal();
      onNotify(res.message, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error instalando desde el enlace', 'error');
    } finally {
      setInstallingLink(false);
    }
  };

  useEffect(() => {
    void runMarketplaceSearch('', 'all');
  }, []);

  const handleInspectGuide = async (item: MarketplaceItem) => {
    setInspectingId(item.id);
    try {
      const guide = await window.dopeyes.inspectGithubRepoInstall(item.fullName);
      setInspectedMap((prev) => ({ ...prev, [item.id]: guide }));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo leer el README del repositorio', 'error');
    } finally {
      setInspectingId(null);
    }
  };

  const handleEasyInstall = async (item: MarketplaceItem, cliCmd?: string) => {
    setInstallingId(item.id);
    try {
      let guide = inspectedMap[item.id];
      if (!guide && item.source === 'github') {
        guide = await window.dopeyes.inspectGithubRepoInstall(item.fullName);
        setInspectedMap((prev) => ({ ...prev, [item.id]: guide }));
      }
      const enrichedItem: MarketplaceItem = guide
        ? {
            ...item,
            skillInstruction: guide.skillInstruction || item.skillInstruction,
            installCommands: guide.installCommands.length ? guide.installCommands : item.installCommands,
            safetyLevel: guide.safetyLevel,
            safetyNotes: guide.safetyNotes,
          }
        : item;

      const res = await window.dopeyes.easyInstallMarketplaceItem({
        item: enrichedItem,
        runCliCommand: cliCmd,
        workspaceDir,
      });
      onExtensionsUpdated(res.extensions);
      if (cliCmd) onOpenTerminal();
      onNotify(res.message, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error instalando', 'error');
    } finally {
      setInstallingId(null);
    }
  };

  const handleCreateSkill = async () => {
    if (!skillName.trim() || !skillInstruction.trim()) {
      onNotify('Completa nombre e instrucción de la Skill.', 'error');
      return;
    }
    const next = await window.dopeyes.saveSkill({
      id: '',
      name: skillName.trim(),
      description: skillDesc.trim() || 'Skill personalizada',
      category: skillCategory,
      instruction: skillInstruction.trim(),
      enabled: true,
    });
    onExtensionsUpdated(next);
    setSkillName('');
    setSkillDesc('');
    setSkillInstruction('');
    onNotify('Skill guardada y activada.', 'success');
  };

  const handleCreatePlugin = async () => {
    if (!pluginName.trim()) {
      onNotify('Indica el nombre del Plugin/Addon.', 'error');
      return;
    }
    const next = await window.dopeyes.savePlugin({
      id: '',
      name: pluginName.trim(),
      version: '1.0.0',
      description: pluginDesc.trim() || 'Addon local personalizado',
      kind: pluginKind,
      enabled: true,
      promptHook: pluginHook.trim() || undefined,
      capabilities: ['custom', pluginHook.trim() ? 'prompt-hook' : 'addon'],
    });
    onExtensionsUpdated(next);
    setPluginName('');
    setPluginDesc('');
    setPluginHook('');
    onNotify('Plugin/Addon añadido.', 'success');
  };

  const handleImportPlugin = async () => {
    const file = await window.dopeyes.pickJsonFile();
    if (!file) return;
    try {
      const next = await window.dopeyes.importPluginFile(file);
      onExtensionsUpdated(next);
      onNotify('Plugin JSON importado correctamente.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'JSON inválido', 'error');
    }
  };

  const handleCreateRestriction = async () => {
    if (!ruleName.trim() || !rulePrompt.trim()) {
      onNotify('Completa el nombre y la regla de restricción.', 'error');
      return;
    }
    const next = await window.dopeyes.saveRestriction({
      id: '',
      name: ruleName.trim(),
      description: ruleDesc.trim() || 'Restricción personalizada',
      severity: ruleSeverity,
      enabled: true,
      rulePrompt: rulePrompt.trim(),
    });
    onExtensionsUpdated(next);
    setRuleName('');
    setRuleDesc('');
    setRulePrompt('');
    onNotify('Restricción activada.', 'success');
  };

  const handleCreateSubAgent = async () => {
    if (!subName.trim() || !subRole.trim()) {
      onNotify('Indica nombre y rol del Sub-Agente.', 'error');
      return;
    }
    const next = await window.dopeyes.saveSubAgent({
      id: '',
      name: subName.trim(),
      role: subRole.trim(),
      provider: subProvider,
      model: subModel,
      skillIds: [],
      systemPrompt: subPrompt.trim() || `Eres ${subName.trim()}, especialista en ${subRole.trim()}.`,
      useBrain: subUseBrain,
    });
    onExtensionsUpdated(next);
    setSubName('');
    setSubRole('');
    setSubPrompt('');
    onNotify('Sub-Agente creado.', 'success');
  };

  return (
    <div className="h-full flex flex-col overflow-hidden bg-[#0b0e14]">
      {/* Header & Tabs */}
      <div className="px-5 py-3.5 border-b border-zinc-800/80 bg-[#0e1118] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div>
          <h1 className="text-base font-bold text-white flex items-center gap-2">
            <Store className="w-4 h-4 text-indigo-400" />
            Marketplace, Skills, Plugins & Restricciones
          </h1>
          <p className="text-[11px] text-zinc-400">
            Instala skills y MCPs de Claude, ChatGPT/Codex o busca Top 5 repos seguros en GitHub con Easy Install.
          </p>
        </div>

        <div className="flex flex-wrap rounded-lg bg-zinc-900 border border-zinc-800 p-0.5 text-xs">
          {(
            [
              ['marketplace', 'Marketplace', <Store key="m" className="w-3.5 h-3.5" />],
              ['skills', `Skills (${extensions.skills.length})`, <Sparkles key="s" className="w-3.5 h-3.5" />],
              ['plugins', `Plugins (${extensions.plugins.length})`, <Puzzle key="p" className="w-3.5 h-3.5" />],
              ['restrictions', `Reglas (${extensions.restrictions.length})`, <ShieldAlert key="r" className="w-3.5 h-3.5" />],
              ['subagents', `Sub-Agentes (${extensions.subAgents.length})`, <Bot key="b" className="w-3.5 h-3.5" />],
            ] as const
          ).map(([id, label, icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-2.5 py-1.5 rounded-md flex items-center gap-1.5 transition ${
                tab === id ? 'bg-indigo-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {icon}
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        {/* MARKETPLACE TAB */}
        {tab === 'marketplace' && (
          <div className="space-y-4">
            {/* Search + Link Analyzer + Source Selector */}
            <div className="rounded-2xl border border-zinc-800 bg-[#121620] p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[220px]">
                  {isUrlQuery ? (
                    <Link2 className="w-3.5 h-3.5 text-cyan-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  ) : (
                    <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  )}
                  <input
                    type="text"
                    value={mktQuery}
                    onChange={(e) => setMktQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void runMarketplaceSearch(mktQuery, mktSource);
                    }}
                    placeholder="Buscar skills/MCPs o pegar un link (GitHub, npm, PyPI, SKILL.md) para analizar qué instalará..."
                    className={`w-full bg-zinc-950 border rounded-xl pl-9 pr-3 py-2 text-xs text-zinc-100 outline-none transition ${
                      isUrlQuery
                        ? 'border-cyan-500/60 focus:border-cyan-400'
                        : 'border-zinc-800 focus:border-indigo-500'
                    }`}
                  />
                </div>
                <button
                  type="button"
                  disabled={mktLoading}
                  onClick={() => void runMarketplaceSearch(mktQuery, mktSource)}
                  className={`px-4 py-2 rounded-xl text-white text-xs font-semibold flex items-center gap-1.5 transition ${
                    isUrlQuery
                      ? 'bg-cyan-600 hover:bg-cyan-500'
                      : 'bg-indigo-600 hover:bg-indigo-500'
                  }`}
                >
                  {mktLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : isUrlQuery ? (
                    <Link2 className="w-3.5 h-3.5" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  {isUrlQuery ? 'Analizar Link' : 'Buscar'}
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ['all', 'Todos (Auto-fallback GitHub Top 5)'],
                      ['claude', 'Claude Marketplace / MCP'],
                      ['chatgpt', 'ChatGPT / Codex'],
                      ['github', 'GitHub Top 5 ⭐'],
                    ] as const
                  ).map(([src, label]) => (
                    <button
                      key={src}
                      type="button"
                      onClick={() => {
                        setMktSource(src);
                        void runMarketplaceSearch(mktQuery, src);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition ${
                        mktSource === src
                          ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-200'
                          : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {isUrlQuery ? (
                  <span className="text-[11px] text-cyan-300 flex items-center gap-1">
                    <Link2 className="w-3.5 h-3.5" />
                    Link detectado — pulsa Enter para analizar qué instalará antes de confirmar
                  </span>
                ) : githubFallbackUsed ? (
                  <span className="text-[11px] text-emerald-300 flex items-center gap-1">
                    <Github className="w-3.5 h-3.5" />
                    Incluyendo Top 5 repos de GitHub con más ⭐
                  </span>
                ) : null}
              </div>
            </div>

            {/* Analyzed Link Pre-Install Preview ("Qué instalará") */}
            {linkAnalysis && (
              <div className="rounded-2xl border border-cyan-500/40 bg-[#101826] p-5 space-y-4 shadow-xl shadow-cyan-950/30">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-500/40 text-cyan-200">
                        <Link2 className="w-3 h-3" />
                        Análisis de Link
                      </span>
                      <span className="text-[10.5px] font-mono uppercase px-2 py-0.5 rounded bg-indigo-500/20 border border-indigo-500/35 text-indigo-200">
                        {linkAnalysis.detectedKind === 'blender_addon'
                          ? 'BLENDER ADDON'
                          : linkAnalysis.detectedKind.toUpperCase()}
                      </span>
                      {linkAnalysis.item.stars > 0 && (
                        <span className="text-[10.5px] font-mono text-amber-300 flex items-center gap-1">
                          <Star className="w-3 h-3 fill-amber-300" />
                          {linkAnalysis.item.stars.toLocaleString()}
                        </span>
                      )}
                      {linkAnalysis.item.license && (
                        <span className="text-[10.5px] font-mono text-zinc-400">
                          {linkAnalysis.item.license}
                        </span>
                      )}
                    </div>
                    <h2 className="text-sm font-bold text-white">{linkAnalysis.item.name}</h2>
                    <p className="text-xs text-zinc-300">{linkAnalysis.summary}</p>
                    <div className="text-[10.5px] font-mono text-cyan-300/80 truncate">
                      {linkAnalysis.url}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => window.dopeyes.openExternalUrl(linkAnalysis.url)}
                      className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300"
                      title="Abrir link en navegador"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setLinkAnalysis(null)}
                      className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-400 hover:text-white"
                      title="Cerrar análisis"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Security Summary */}
                <div
                  className={`rounded-xl px-3 py-2 text-[11px] border flex items-start gap-2 ${
                    linkAnalysis.item.safetyLevel === 'safe'
                      ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200'
                      : linkAnalysis.item.safetyLevel === 'review'
                        ? 'bg-amber-500/10 border-amber-500/25 text-amber-200'
                        : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">
                      {linkAnalysis.item.safetyLevel === 'safe'
                        ? 'Chequeo seguro'
                        : linkAnalysis.item.safetyLevel === 'review'
                          ? 'Revisar antes de instalar'
                          : 'Precaución detectada'}
                      :
                    </span>{' '}
                    {linkAnalysis.item.safetyNotes.join(' · ')}
                  </div>
                </div>

                {/* Runtimes, Env Vars & Detected Files */}
                {(linkAnalysis.requiredRuntimes.length > 0 ||
                  linkAnalysis.requiredEnvVars.length > 0 ||
                  linkAnalysis.filesDetected.length > 0) && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px]">
                    {linkAnalysis.requiredRuntimes.length > 0 && (
                      <div className="rounded-xl bg-zinc-950/80 border border-zinc-800 p-2.5 space-y-1">
                        <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                          Requisitos detectados
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {linkAnalysis.requiredRuntimes.map((rt) => (
                            <span
                              key={rt}
                              className="px-2 py-0.5 rounded bg-indigo-500/15 border border-indigo-500/30 text-indigo-200 font-mono text-[10px]"
                            >
                              {rt}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {linkAnalysis.requiredEnvVars.length > 0 && (
                      <div className="rounded-xl bg-zinc-950/80 border border-zinc-800 p-2.5 space-y-1">
                        <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                          Variables de entorno mencionadas
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {linkAnalysis.requiredEnvVars.map((ev) => (
                            <span
                              key={ev}
                              className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-200 font-mono text-[10px]"
                            >
                              {ev}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {linkAnalysis.filesDetected.length > 0 && (
                      <div className="rounded-xl bg-zinc-950/80 border border-zinc-800 p-2.5 space-y-1">
                        <div className="text-[10px] uppercase tracking-wider text-zinc-500 flex items-center gap-1">
                          <FileCode2 className="w-3 h-3" />
                          Archivos clave encontrados
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {linkAnalysis.filesDetected.slice(0, 6).map((f) => (
                            <span
                              key={f}
                              className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-300 font-mono text-[10px]"
                            >
                              {f}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Exact "What Will Be Installed" Checklist */}
                <div className="space-y-2">
                  <div className="text-xs font-bold text-white">
                    ¿Qué se instalará? (elige qué aplicar antes de confirmar)
                  </div>
                  <div className="space-y-2">
                    {linkAnalysis.whatWillInstall.map((action) => {
                      const checked = selectedActionIds.includes(action.id);
                      const isInfoOnly = action.type === 'blender_addon';
                      return (
                        <label
                          key={action.id}
                          className={`block rounded-xl border p-3 transition ${
                            isInfoOnly
                              ? 'bg-orange-500/5 border-orange-500/25'
                              : checked
                                ? 'bg-cyan-500/10 border-cyan-500/40 cursor-pointer'
                                : 'bg-zinc-950/70 border-zinc-800 hover:border-zinc-700 cursor-pointer'
                          }`}
                        >
                          <div className="flex items-start gap-2.5">
                            {!isInfoOnly && (
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleLinkAction(action.id)}
                                className="mt-0.5 accent-cyan-500"
                              />
                            )}
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-white">
                                  {action.title}
                                </span>
                                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-zinc-300">
                                  {action.target}
                                </span>
                              </div>
                              <p className="text-[11px] text-zinc-400 leading-relaxed">
                                {action.detail}
                              </p>
                              {action.command && (
                                <div className="mt-1 px-2.5 py-1.5 rounded-lg bg-black/70 border border-zinc-800 font-mono text-[11px] text-cyan-200 overflow-x-auto">
                                  $ {action.command}
                                </div>
                              )}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {linkAnalysis.readmeExcerpt && (
                  <details className="text-[11px] text-zinc-400">
                    <summary className="cursor-pointer hover:text-zinc-200">
                      Ver extracto del README / documentación analizada
                    </summary>
                    <pre className="mt-1.5 p-2.5 rounded-xl bg-zinc-950 border border-zinc-800 whitespace-pre-wrap font-mono text-[10px] max-h-36 overflow-y-auto">
                      {linkAnalysis.readmeExcerpt}
                    </pre>
                  </details>
                )}

                {/* Confirm / Cancel Row */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-800/80">
                  <span className="text-[11px] text-zinc-400">
                    Nada se instala ni ejecuta hasta que presiones confirmar.
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setLinkAnalysis(null)}
                      className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs text-zinc-300"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={installingLink || selectedActionIds.length === 0}
                      onClick={() => void handleInstallAnalyzedLink()}
                      className="px-4 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 shadow-lg shadow-cyan-600/20 transition"
                    >
                      {installingLink ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      Confirmar e Instalar ({selectedActionIds.length})
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Results Grid */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
              {mktItems.map((item) => {
                const guide = inspectedMap[item.id];
                const safetyLevel = guide?.safetyLevel ?? item.safetyLevel;
                const safetyNotes = guide?.safetyNotes ?? item.safetyNotes;
                const commands = guide?.installCommands?.length
                  ? guide.installCommands
                  : item.installCommands;
                const alreadyInstalled =
                  extensions.skills.some((s) => s.id === `mkt-${item.id}`) ||
                  extensions.plugins.some((p) => p.id === `mkt-${item.id}`);

                return (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-zinc-800 bg-[#121620] p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold text-white">{item.name}</span>
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded uppercase font-semibold border ${
                                item.source === 'claude'
                                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                  : item.source === 'chatgpt'
                                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                    : 'bg-zinc-800 text-zinc-200 border-zinc-700'
                              }`}
                            >
                              {item.source}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-400 uppercase">
                              {item.kind}
                            </span>
                          </div>
                          <div className="text-[10.5px] font-mono text-zinc-500 mt-0.5">
                            {item.fullName}
                            {item.license ? ` · ${item.license}` : ''}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[11px] font-mono text-amber-300 flex items-center gap-1 bg-amber-500/10 border border-amber-500/25 px-2 py-0.5 rounded-full">
                            <Star className="w-3 h-3 fill-amber-300" />
                            {item.stars.toLocaleString()}
                          </span>
                          <button
                            type="button"
                            onClick={() => window.dopeyes.openExternalUrl(item.url)}
                            className="p-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white"
                            title="Abrir en GitHub"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <p className="text-xs text-zinc-300 leading-relaxed">{item.description}</p>

                      {/* Security Check Badge */}
                      <div
                        className={`rounded-lg px-2.5 py-1.5 text-[10.5px] border flex items-start gap-2 ${
                          safetyLevel === 'safe'
                            ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200'
                            : safetyLevel === 'review'
                              ? 'bg-amber-500/10 border-amber-500/25 text-amber-200'
                              : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                        }`}
                      >
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <div>
                          <span className="font-semibold">
                            {safetyLevel === 'safe'
                              ? 'Chequeo seguro'
                              : safetyLevel === 'review'
                                ? 'Revisar antes de ejecutar'
                                : 'Precaución detectada en README'}
                            :
                          </span>{' '}
                          {safetyNotes.join(' · ')}
                        </div>
                      </div>

                      {/* Parsed Install Commands from README */}
                      {commands.length > 0 && (
                        <div className="space-y-1">
                          <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                            Comandos detectados en Install Guide
                          </div>
                          {commands.slice(0, 2).map((cmd) => (
                            <div
                              key={cmd}
                              className="flex items-center justify-between gap-2 bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 font-mono text-[11px] text-cyan-200"
                            >
                              <span className="truncate">{cmd}</span>
                              <button
                                type="button"
                                disabled={installingId === item.id || safetyLevel === 'caution'}
                                onClick={() => void handleEasyInstall(item, cmd)}
                                className="px-2 py-0.5 rounded bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-white text-[10px] font-sans font-medium flex items-center gap-1 shrink-0"
                                title="Instalar en DopEyes y ejecutar este comando en Terminal"
                              >
                                <Terminal className="w-3 h-3" />
                                Easy Install + CLI
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {guide?.readmeExcerpt && (
                        <details className="text-[11px] text-zinc-400">
                          <summary className="cursor-pointer hover:text-zinc-200">
                            Ver extracto de la guía del README
                          </summary>
                          <pre className="mt-1.5 p-2 rounded-lg bg-zinc-950 border border-zinc-800 whitespace-pre-wrap font-mono text-[10px] max-h-32 overflow-y-auto">
                            {guide.readmeExcerpt}
                          </pre>
                        </details>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-800/70">
                      <button
                        type="button"
                        disabled={inspectingId === item.id}
                        onClick={() => void handleInspectGuide(item)}
                        className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] text-zinc-200 flex items-center gap-1.5"
                      >
                        {inspectingId === item.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Github className="w-3.5 h-3.5" />
                        )}
                        Leer Install Guide
                      </button>

                      <button
                        type="button"
                        disabled={installingId === item.id}
                        onClick={() => void handleEasyInstall(item)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                          alreadyInstalled
                            ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-200'
                            : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                        }`}
                      >
                        {installingId === item.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : alreadyInstalled ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <Download className="w-3.5 h-3.5" />
                        )}
                        {alreadyInstalled ? 'Instalado' : 'Easy Install en DopEyes'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* SKILLS */}
        {tab === 'skills' && (
          <>
            <div className="rounded-2xl border border-zinc-800 bg-[#121620] p-4 space-y-3">
              <div className="text-xs font-bold text-white flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5 text-indigo-400" />
                Nueva Skill (Prompt Booster)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <input
                  value={skillName}
                  onChange={(e) => setSkillName(e.target.value)}
                  placeholder="Nombre (ej: Experto Next.js)"
                  className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-100 outline-none"
                />
                <input
                  value={skillDesc}
                  onChange={(e) => setSkillDesc(e.target.value)}
                  placeholder="Descripción breve"
                  className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-100 outline-none"
                />
                <select
                  value={skillCategory}
                  onChange={(e) => setSkillCategory(e.target.value as SkillItem['category'])}
                  className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-200 outline-none"
                >
                  <option value="custom">Custom</option>
                  <option value="code">Código</option>
                  <option value="ui">UI / Diseño</option>
                  <option value="architecture">Arquitectura</option>
                  <option value="creative">Creativo 3D/Audio</option>
                  <option value="security">Seguridad</option>
                </select>
              </div>
              <textarea
                rows={2}
                value={skillInstruction}
                onChange={(e) => setSkillInstruction(e.target.value)}
                placeholder="Instrucción exacta que potenciará el prompt..."
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100 outline-none"
              />
              <button
                type="button"
                onClick={() => void handleCreateSkill()}
                className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium"
              >
                Guardar Skill
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {extensions.skills.map((s) => (
                <div
                  key={s.id}
                  className={`rounded-xl border p-4 bg-[#121620] space-y-2 transition ${
                    s.enabled ? 'border-indigo-500/40' : 'border-zinc-800 opacity-75'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-white flex items-center gap-2">
                        {s.name}
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400">
                          {s.category}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-0.5">{s.description}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () =>
                          onExtensionsUpdated(
                            await window.dopeyes.saveSkill({ ...s, enabled: !s.enabled })
                          )
                        }
                        className={`px-2.5 py-1 rounded-full text-[10.5px] font-medium border ${
                          s.enabled
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                            : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                        }`}
                      >
                        {s.enabled ? 'Activa' : 'Inactiva'}
                      </button>
                      {!s.builtIn && (
                        <button
                          type="button"
                          onClick={async () =>
                            onExtensionsUpdated(await window.dopeyes.deleteSkill(s.id))
                          }
                          className="text-zinc-500 hover:text-rose-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-[11px] font-mono text-zinc-400 bg-zinc-950/70 p-2 rounded-lg border border-zinc-800/80">
                    {s.instruction}
                  </p>
                </div>
              ))}
            </div>
          </>
        )}

        {/* PLUGINS & ADDONS */}
        {tab === 'plugins' && (
          <>
            <div className="rounded-2xl border border-zinc-800 bg-[#121620] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-white">Crear o Importar Plugin / Addon</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleImportPlugin()}
                    className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs text-zinc-200 flex items-center gap-1.5"
                  >
                    <Upload className="w-3.5 h-3.5 text-cyan-400" />
                    Importar JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => window.dopeyes.openPathInExplorer(extensions.pluginsDir)}
                    className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs text-zinc-200 flex items-center gap-1.5"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Carpeta plugins
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <input
                  value={pluginName}
                  onChange={(e) => setPluginName(e.target.value)}
                  placeholder="Nombre del Plugin / Addon"
                  className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-100 outline-none"
                />
                <input
                  value={pluginDesc}
                  onChange={(e) => setPluginDesc(e.target.value)}
                  placeholder="Descripción"
                  className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-100 outline-none"
                />
                <select
                  value={pluginKind}
                  onChange={(e) => setPluginKind(e.target.value as 'plugin' | 'addon')}
                  className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-200 outline-none"
                >
                  <option value="plugin">Plugin</option>
                  <option value="addon">Addon</option>
                </select>
              </div>
              <input
                value={pluginHook}
                onChange={(e) => setPluginHook(e.target.value)}
                placeholder="Prompt Hook opcional..."
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-100 outline-none"
              />
              <button
                type="button"
                onClick={() => void handleCreatePlugin()}
                className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium"
              >
                Añadir Plugin / Addon
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {extensions.plugins.map((p: AddonPlugin) => (
                <div
                  key={p.id}
                  className={`rounded-xl border p-4 bg-[#121620] space-y-2 ${
                    p.enabled ? 'border-cyan-500/35' : 'border-zinc-800 opacity-70'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-white flex items-center gap-2">
                        {p.name}
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400">
                          {p.kind} v{p.version}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-0.5">{p.description}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () =>
                          onExtensionsUpdated(
                            await window.dopeyes.savePlugin({ ...p, enabled: !p.enabled })
                          )
                        }
                        className={`px-2.5 py-1 rounded-full text-[10.5px] font-medium border ${
                          p.enabled
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                            : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                        }`}
                      >
                        {p.enabled ? 'Activo' : 'Off'}
                      </button>
                      {!p.builtIn && (
                        <button
                          type="button"
                          onClick={async () =>
                            onExtensionsUpdated(await window.dopeyes.deletePlugin(p.id))
                          }
                          className="text-zinc-500 hover:text-rose-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {/* RESTRICTIONS */}
        {tab === 'restrictions' && (
          <>
            <div className="rounded-2xl border border-zinc-800 bg-[#121620] p-4 space-y-3">
              <div className="text-xs font-bold text-white">Nueva Restricción / Guardrail</div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <input
                  value={ruleName}
                  onChange={(e) => setRuleName(e.target.value)}
                  placeholder="Nombre (ej: No tocar .env)"
                  className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-100 outline-none"
                />
                <input
                  value={ruleDesc}
                  onChange={(e) => setRuleDesc(e.target.value)}
                  placeholder="Descripción"
                  className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-100 outline-none"
                />
                <select
                  value={ruleSeverity}
                  onChange={(e) => setRuleSeverity(e.target.value as 'hard' | 'warn')}
                  className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-200 outline-none"
                >
                  <option value="hard">Bloqueo Estricto (HARD)</option>
                  <option value="warn">Advertencia (WARN)</option>
                </select>
              </div>
              <textarea
                rows={2}
                value={rulePrompt}
                onChange={(e) => setRulePrompt(e.target.value)}
                placeholder="Regla que todos los agentes deben obedecer..."
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100 outline-none"
              />
              <button
                type="button"
                onClick={() => void handleCreateRestriction()}
                className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium"
              >
                Añadir Restricción
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {extensions.restrictions.map((r: RestrictionRule) => (
                <div
                  key={r.id}
                  className={`rounded-xl border p-4 bg-[#121620] space-y-2 ${
                    r.enabled ? 'border-rose-500/35' : 'border-zinc-800 opacity-70'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-white flex items-center gap-2">
                        {r.name}
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 uppercase">
                          {r.severity}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-0.5">{r.description}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () =>
                          onExtensionsUpdated(
                            await window.dopeyes.saveRestriction({ ...r, enabled: !r.enabled })
                          )
                        }
                        className={`px-2.5 py-1 rounded-full text-[10.5px] font-medium border ${
                          r.enabled
                            ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                            : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                        }`}
                      >
                        {r.enabled ? 'Activa' : 'Off'}
                      </button>
                      {!r.builtIn && (
                        <button
                          type="button"
                          onClick={async () =>
                            onExtensionsUpdated(await window.dopeyes.deleteRestriction(r.id))
                          }
                          className="text-zinc-500 hover:text-rose-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {/* SUB-AGENTS */}
        {tab === 'subagents' && (
          <>
            <div className="rounded-2xl border border-zinc-800 bg-[#121620] p-4 space-y-3">
              <div className="text-xs font-bold text-white">Crear Sub-Agente Especializado</div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
                <input
                  value={subName}
                  onChange={(e) => setSubName(e.target.value)}
                  placeholder="Nombre"
                  className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-100 outline-none"
                />
                <input
                  value={subRole}
                  onChange={(e) => setSubRole(e.target.value)}
                  placeholder="Rol"
                  className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-100 outline-none"
                />
                <select
                  value={subProvider}
                  onChange={(e) => {
                    const p = e.target.value as ProviderId;
                    setSubProvider(p);
                    setSubModel(configs[p]?.model || PROVIDERS_META[p].defaultModel);
                  }}
                  className="bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-200 outline-none"
                >
                  {PROVIDER_ORDER.map((pid) => (
                    <option key={pid} value={pid}>
                      {PROVIDERS_META[pid].name}
                    </option>
                  ))}
                </select>
                <ModelSelector
                  provider={subProvider}
                  config={configs[subProvider]}
                  value={subModel}
                  onChange={setSubModel}
                />
              </div>
              <textarea
                rows={2}
                value={subPrompt}
                onChange={(e) => setSubPrompt(e.target.value)}
                placeholder="Instrucciones del Sub-Agente..."
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100 outline-none"
              />
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={subUseBrain}
                    onChange={(e) => setSubUseBrain(e.target.checked)}
                    className="accent-emerald-500"
                  />
                  Usar Cerebro del Proyecto
                </label>
                <button
                  type="button"
                  onClick={() => void handleCreateSubAgent()}
                  className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium"
                >
                  Guardar Sub-Agente
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {extensions.subAgents.map((sub: SubAgentTemplate) => (
                <div
                  key={sub.id}
                  className="rounded-xl border border-zinc-800 bg-[#121620] p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-white">{sub.name}</div>
                      <div className="text-[11px] text-zinc-400">{sub.role}</div>
                    </div>
                    {!sub.builtIn && (
                      <button
                        type="button"
                        onClick={async () =>
                          onExtensionsUpdated(await window.dopeyes.deleteSubAgent(sub.id))
                        }
                        className="text-zinc-500 hover:text-rose-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <ProviderBadge id={sub.provider} size="xs" />
                    <ModelSelector
                      provider={sub.provider}
                      config={configs[sub.provider]}
                      value={sub.model}
                      onChange={async (m) =>
                        onExtensionsUpdated(await window.dopeyes.saveSubAgent({ ...sub, model: m }))
                      }
                      compact
                    />
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
