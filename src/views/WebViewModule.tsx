import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Cpu,
  ExternalLink,
  Globe,
  Plus,
  RotateCw,
  X,
} from 'lucide-react';
import type { ElectronWebviewElement } from '../types/window';

interface WebTab {
  id: string;
  title: string;
  url: string;
}

interface WebViewModuleProps {
  externalRequest?: { url: string; title: string; nonce: number } | null;
}

const QUICK_BOOKMARKS = [
  { label: 'Localhost 5173', url: 'http://localhost:5173' },
  { label: 'Localhost 3000', url: 'http://localhost:3000' },
  { label: 'Claude', url: 'https://claude.ai' },
  { label: 'ChatGPT / Codex', url: 'https://chatgpt.com' },
  { label: 'Google AI Studio', url: 'https://aistudio.google.com' },
  { label: 'Tripo3D', url: 'https://studio.tripo3d.ai' },
  { label: 'ElevenLabs', url: 'https://elevenlabs.io/app' },
];

function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return 'https://claude.ai';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^localhost(:\d+)?/i.test(trimmed) || /^127\.0\.0\.1/.test(trimmed)) {
    return `http://${trimmed}`;
  }
  return `https://${trimmed}`;
}

export function WebViewModule({ externalRequest }: WebViewModuleProps) {
  const [tabs, setTabs] = useState<WebTab[]>([
    { id: 'tab-1', title: 'Localhost 5173', url: 'http://localhost:5173' },
  ]);
  const [activeId, setActiveId] = useState<string>('tab-1');
  const [urlInput, setUrlInput] = useState<string>('http://localhost:5173');
  const [lowRamMode, setLowRamMode] = useState<boolean>(true);
  const webviewRefs = useRef<Record<string, ElectronWebviewElement | null>>({});

  const activeTab = tabs.find((t) => t.id === activeId) ?? tabs[0];

  useEffect(() => {
    if (!externalRequest) return;
    const id = `tab-${Date.now().toString(36)}`;
    const next: WebTab = { id, title: externalRequest.title, url: externalRequest.url };
    setTabs((prev) => [...prev, next]);
    setActiveId(id);
    setUrlInput(externalRequest.url);
  }, [externalRequest]);

  const selectTab = (tab: WebTab) => {
    setActiveId(tab.id);
    setUrlInput(tab.url);
  };

  const addTab = (url = 'https://claude.ai', title = 'Nueva pestaña') => {
    const id = `tab-${Date.now().toString(36)}`;
    const next: WebTab = { id, title, url };
    setTabs((prev) => [...prev, next]);
    setActiveId(id);
    setUrlInput(url);
  };

  const closeTab = (id: string) => {
    if (tabs.length <= 1) return;
    const remaining = tabs.filter((t) => t.id !== id);
    setTabs(remaining);
    if (activeId === id) {
      const fallback = remaining[remaining.length - 1];
      setActiveId(fallback.id);
      setUrlInput(fallback.url);
    }
  };

  const navigateActive = (rawUrl: string) => {
    const finalUrl = normalizeUrl(rawUrl);
    setUrlInput(finalUrl);
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? {
              ...t,
              url: finalUrl,
              title: finalUrl.replace(/^https?:\/\//, '').split('/')[0] || 'Web',
            }
          : t
      )
    );
    const wv = webviewRefs.current[activeTab.id];
    if (wv) {
      void wv.loadURL(finalUrl).catch(() => {});
    }
  };

  return (
    <div className="h-full flex flex-col overflow-hidden bg-[#0b0e14]">
      {/* Tab Strip */}
      <div className="px-2 pt-2 bg-[#0e1118] border-b border-zinc-800/80 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1 overflow-x-auto">
          {tabs.map((tab) => {
            const active = tab.id === activeTab.id;
            return (
              <div
                key={tab.id}
                onClick={() => selectTab(tab)}
                className={`px-3 py-1.5 rounded-t-lg text-xs flex items-center gap-2 cursor-pointer border-t border-x max-w-[190px] transition ${
                  active
                    ? 'bg-[#141925] border-zinc-700 text-white'
                    : 'bg-zinc-900/40 border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Globe className="w-3 h-3 text-indigo-400 shrink-0" />
                <span className="truncate">{tab.title}</span>
                {tabs.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      closeTab(tab.id);
                    }}
                    className="text-zinc-500 hover:text-rose-400 shrink-0"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
          <button
            type="button"
            onClick={() => addTab('https://claude.ai', 'Claude')}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition shrink-0"
            title="Abrir nueva pestaña"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Low RAM Hibernation toggle */}
        <button
          type="button"
          onClick={() => setLowRamMode((v) => !v)}
          className={`mb-1 px-2 py-0.5 rounded text-[10px] border flex items-center gap-1 shrink-0 transition ${
            lowRamMode
              ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
              : 'bg-zinc-900 border-zinc-800 text-zinc-400'
          }`}
          title="Hiberna pestañas inactivas para mantener el consumo de RAM al mínimo"
        >
          <Cpu className="w-3 h-3" />
          {lowRamMode ? 'Hibernación RAM ON' : 'Multi-proceso'}
        </button>
      </div>

      {/* Navigation Bar */}
      <div className="px-3 py-2 bg-[#141925] border-b border-zinc-800/80 flex items-center gap-2 shrink-0">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => webviewRefs.current[activeTab.id]?.goBack()}
            className="p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-400 hover:text-white"
            title="Atrás"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => webviewRefs.current[activeTab.id]?.goForward()}
            className="p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-400 hover:text-white"
            title="Adelante"
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => webviewRefs.current[activeTab.id]?.reload()}
            className="p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-400 hover:text-white"
            title="Recargar"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
        </div>

        <input
          type="text"
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') navigateActive(urlInput);
          }}
          className="flex-1 bg-zinc-950 border border-zinc-800 focus:border-indigo-500 rounded-lg px-3 py-1.5 text-xs font-mono text-zinc-200 outline-none"
          placeholder="https://... o localhost:5173"
        />

        <button
          type="button"
          onClick={() => window.dopeyes.openExternalUrl(activeTab.url)}
          className="p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-400 hover:text-white"
          title="Abrir en navegador del sistema"
        >
          <ExternalLink className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Quick Bookmarks */}
      <div className="px-3 py-1.5 bg-[#0e1118] border-b border-zinc-800/70 flex items-center gap-1.5 overflow-x-auto shrink-0">
        {QUICK_BOOKMARKS.map((bm) => (
          <button
            key={bm.label}
            type="button"
            onClick={() => addTab(bm.url, bm.label)}
            className="text-[10.5px] px-2 py-0.5 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 shrink-0 transition"
          >
            + {bm.label}
          </button>
        ))}
      </div>

      {/* WebView Panes: when Low RAM Mode is ON, only mount the active tab! */}
      <div className="flex-1 relative min-h-0 bg-[#0b0e14]">
        {(lowRamMode ? [activeTab] : tabs).map((tab) => {
          const active = tab.id === activeTab.id;
          return (
            <webview
              key={tab.id}
              ref={(el: HTMLElement | null) => {
                webviewRefs.current[tab.id] = el as ElectronWebviewElement | null;
              }}
              src={tab.url}
              partition="persist:dopeyes-webview"
              allowpopups={true}
              className={`absolute inset-0 w-full h-full bg-white ${active ? 'flex' : 'hidden'}`}
            />
          );
        })}
      </div>
    </div>
  );
}
