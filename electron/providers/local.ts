import crypto from 'node:crypto';
import type {
  ExecutionRequest,
  ExecutionResult,
  ProviderConfig,
  ProviderStatus,
} from '@shared/types';
import {
  makeEvent,
  nowIso,
  readSseStream,
  type EmitEventFn,
  type ProviderAdapter,
  type ProviderContext,
} from './base';

export interface LocalDetectionResult {
  running: boolean;
  backend?: 'ollama' | 'lmstudio' | 'openai-compat';
  baseUrl?: string;
  models: string[];
  loadedModels: string[];
  message: string;
}

const DEFAULT_OLLAMA_URL = 'http://127.0.0.1:11434';
const DEFAULT_LMSTUDIO_URL = 'http://127.0.0.1:1234';

export async function detectLocalServer(customBaseUrl?: string): Promise<LocalDetectionResult> {
  const candidates: Array<{ url: string; preferred?: 'ollama' | 'lmstudio' | 'openai-compat' }> = [];
  if (customBaseUrl?.trim()) {
    candidates.push({ url: customBaseUrl.trim().replace(/\/+$/, '') });
  }
  if (!candidates.some((c) => c.url === DEFAULT_OLLAMA_URL)) {
    candidates.push({ url: DEFAULT_OLLAMA_URL, preferred: 'ollama' });
  }
  if (!candidates.some((c) => c.url === DEFAULT_LMSTUDIO_URL)) {
    candidates.push({ url: DEFAULT_LMSTUDIO_URL, preferred: 'lmstudio' });
  }

  for (const candidate of candidates) {
    // 1. Try Ollama API (/api/tags + /api/ps)
    if (!candidate.preferred || candidate.preferred === 'ollama') {
      try {
        const tagsRes = await fetch(`${candidate.url}/api/tags`, {
          signal: AbortSignal.timeout(2200),
        });
        if (tagsRes.ok) {
          const tagsJson = (await tagsRes.json()) as {
            models?: Array<{ name?: string; model?: string }>;
          };
          const models = (tagsJson.models ?? [])
            .map((m) => m.name || m.model || '')
            .filter(Boolean);

          // Check currently loaded/running models in VRAM via /api/ps
          let loadedModels: string[] = [];
          try {
            const psRes = await fetch(`${candidate.url}/api/ps`, {
              signal: AbortSignal.timeout(1500),
            });
            if (psRes.ok) {
              const psJson = (await psRes.json()) as {
                models?: Array<{ name?: string; model?: string }>;
              };
              loadedModels = (psJson.models ?? [])
                .map((m) => m.name || m.model || '')
                .filter(Boolean);
            }
          } catch {
            // ignore /api/ps errors on older ollama versions
          }

          // Put currently running/loaded models first so e.g. active Qwen is selected immediately
          const ordered = Array.from(new Set([...loadedModels, ...models]));
          return {
            running: true,
            backend: 'ollama',
            baseUrl: candidate.url,
            models: ordered,
            loadedModels,
            message:
              loadedModels.length > 0
                ? `Ollama running (${loadedModels.join(', ')} active in memory · ${ordered.length} total)`
                : ordered.length > 0
                  ? `Ollama running at ${candidate.url} (${ordered.length} models ready)`
                  : `Ollama running at ${candidate.url} (no models pulled yet — run \`ollama pull qwen2.5-coder\`)`,
          };
        }
      } catch {
        // not ollama on this port
      }
    }

    // 2. Try OpenAI-compatible local server (LM Studio, llama.cpp server, vLLM, Jan)
    try {
      const modelsRes = await fetch(`${candidate.url}/v1/models`, {
        signal: AbortSignal.timeout(2200),
      });
      if (modelsRes.ok) {
        const json = (await modelsRes.json()) as { data?: Array<{ id?: string }> };
        const models = (json.data ?? []).map((m) => m.id || '').filter(Boolean);
        const isLmStudio = candidate.url.includes(':1234');
        return {
          running: true,
          backend: isLmStudio ? 'lmstudio' : 'openai-compat',
          baseUrl: candidate.url,
          models,
          loadedModels: models.slice(0, 1),
          message: `${isLmStudio ? 'LM Studio' : 'Local OpenAI Server'} running at ${candidate.url} (${models.length} models)`,
        };
      }
    } catch {
      // continue checking next candidate
    }
  }

  return {
    running: false,
    models: [],
    loadedModels: [],
    message: 'No local LLM detected on Ollama (11434) or LM Studio (1234). Start `ollama serve` or LM Studio to auto-connect.',
  };
}

export const localAdapter: ProviderAdapter = {
  id: 'local',

  async checkStatus(config: ProviderConfig, ctx: ProviderContext): Promise<ProviderStatus> {
    const customUrl = config.extra?.baseUrl || ctx.vault.getApiKey('local') || undefined;
    const detected = await detectLocalServer(
      customUrl && /^https?:\/\//i.test(customUrl) ? customUrl : undefined
    );

    if (detected.running) {
      // Auto-sync discovered local models into store so dropdown always shows live Ollama/Qwen models
      if (detected.models.length > 0) {
        const merged = Array.from(new Set([...detected.models, ...(config.customModels ?? [])])).slice(0, 50);
        const updates: { customModels: string[]; model?: string; extra?: Record<string, string> } = {
          customModels: merged,
          extra: {
            ...(config.extra ?? {}),
            baseUrl: detected.baseUrl || DEFAULT_OLLAMA_URL,
            backend: detected.backend || 'ollama',
          },
        };
        // If current model isn't in the local server's models, auto-pick the first loaded or installed model
        if (!detected.models.includes(config.model)) {
          updates.model = detected.loadedModels[0] || detected.models[0];
        }
        ctx.store.updateProviderConfig('local', updates);
      }

      return {
        id: 'local',
        mode: 'api',
        connected: true,
        cliInstalled: true,
        accountLabel: detected.message,
        quotaLabel: '$0 · Local Unlimited',
        checkedAt: nowIso(),
      };
    }

    return {
      id: 'local',
      mode: 'api',
      connected: false,
      cliInstalled: false,
      error: detected.message,
      checkedAt: nowIso(),
    };
  },

  async execute(
    req: ExecutionRequest,
    config: ProviderConfig,
    ctx: ProviderContext,
    emit: EmitEventFn
  ): Promise<ExecutionResult> {
    const runId = req.runId ?? crypto.randomUUID();
    const effort = req.params?.effort || config.effort || 'medium';
    const customUrl = config.extra?.baseUrl || ctx.vault.getApiKey('local') || undefined;
    const detected = await detectLocalServer(
      customUrl && /^https?:\/\//i.test(customUrl) ? customUrl : undefined
    );

    if (!detected.running || !detected.baseUrl) {
      throw new Error(
        'Local LLM server not running. Start Ollama (`ollama serve`) or LM Studio and click Verify.'
      );
    }

    let model = req.params?.model || config.model || detected.loadedModels[0] || detected.models[0];
    if (!model) {
      throw new Error('No local models installed. Run e.g. `ollama pull qwen2.5-coder` first.');
    }
    if (detected.models.length > 0 && !detected.models.includes(model)) {
      // Try partial prefix match (e.g. "qwen" -> "qwen2.5-coder:7b")
      const prefixMatch = detected.models.find((m) =>
        m.toLowerCase().includes(model.toLowerCase().split(':')[0])
      );
      if (prefixMatch) model = prefixMatch;
    }

    const controller = new AbortController();
    ctx.registerCancel(runId, () => controller.abort());

    const messages: Array<{ role: string; content: string }> = [];
    if (req.systemPrompt) messages.push({ role: 'system', content: req.systemPrompt });
    if (req.messages && req.messages.length > 0) {
      for (const m of req.messages) {
        messages.push({ role: m.role, content: m.content });
      }
    }
    messages.push({ role: 'user', content: req.prompt });

    try {
      if (detected.backend === 'ollama') {
        emit(
          makeEvent(req, runId, {
            kind: 'status',
            message: `Running local Ollama (${model} · effort: ${effort})...`,
          })
        );

        const numPredictMap: Record<string, number> = {
          low: 1024,
          medium: 2048,
          high: 4096,
          xhigh: 6144,
          max: 8192,
        };

        const body: Record<string, unknown> = {
          model,
          stream: true,
          messages,
          options: {
            num_predict: numPredictMap[effort] ?? 2048,
            temperature: req.taskType === 'code' || req.taskType === 'plan' ? 0.2 : 0.6,
          },
        };
        // Support thinking toggle for reasoning models (qwen3, deepseek-r1)
        if (/qwen3|deepseek-r1|qwq/i.test(model)) {
          body.think = effort !== 'low';
        }

        const res = await fetch(`${detected.baseUrl}/api/chat`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
          signal: controller.signal,
        });

        if (!res.ok) {
          const errTxt = await res.text();
          throw new Error(`Ollama API (${res.status}): ${errTxt.slice(0, 300)}`);
        }

        const reader = res.body?.getReader();
        if (!reader) throw new Error('Ollama response stream unavailable.');

        const decoder = new TextDecoder();
        let buffer = '';
        let output = '';
        let inputTok = 0;
        let outputTok = 0;

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? '';
          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line) continue;
            try {
              const parsed = JSON.parse(line) as {
                message?: { content?: string };
                prompt_eval_count?: number;
                eval_count?: number;
              };
              if (parsed.message?.content) {
                output += parsed.message.content;
                emit(makeEvent(req, runId, { kind: 'delta', delta: parsed.message.content }));
              }
              if (typeof parsed.prompt_eval_count === 'number') inputTok = parsed.prompt_eval_count;
              if (typeof parsed.eval_count === 'number') outputTok = parsed.eval_count;
            } catch {
              // ignore malformed ndjson chunk
            }
          }
        }

        emit(makeEvent(req, runId, { kind: 'done', message: `Completed with Ollama (${model})` }));
        return {
          runId,
          provider: 'local',
          model,
          effort,
          output: output.trim(),
          artifacts: [],
          usageTokens: { input: inputTok, output: outputTok, costUsd: 0 },
        };
      }

      // OpenAI-compatible local server (LM Studio, llama.cpp, vLLM)
      emit(
        makeEvent(req, runId, {
          kind: 'status',
          message: `Running local server (${model} · ${detected.baseUrl})...`,
        })
      );

      const res = await fetch(`${detected.baseUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model,
          stream: true,
          messages,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errTxt = await res.text();
        throw new Error(`Local OpenAI Server (${res.status}): ${errTxt.slice(0, 300)}`);
      }

      let output = '';
      let inputTok = 0;
      let outputTok = 0;
      await readSseStream(
        res,
        (data) => {
          if (data === '[DONE]') return;
          try {
            const parsed = JSON.parse(data) as {
              choices?: Array<{ delta?: { content?: string } }>;
              usage?: { prompt_tokens?: number; completion_tokens?: number };
            };
            if (parsed.usage) {
              inputTok = parsed.usage.prompt_tokens ?? inputTok;
              outputTok = parsed.usage.completion_tokens ?? outputTok;
            }
            const delta = parsed.choices?.[0]?.delta?.content;
            if (delta) {
              output += delta;
              emit(makeEvent(req, runId, { kind: 'delta', delta }));
            }
          } catch {
            // ignore
          }
        },
        controller.signal
      );

      emit(makeEvent(req, runId, { kind: 'done', message: `Completed with Local Server (${model})` }));
      return {
        runId,
        provider: 'local',
        model,
        effort,
        output: output.trim(),
        artifacts: [],
        usageTokens: { input: inputTok, output: outputTok, costUsd: 0 },
      };
    } finally {
      ctx.unregisterCancel(runId);
    }
  },
};
