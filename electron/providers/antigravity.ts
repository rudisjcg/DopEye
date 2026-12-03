import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  ExecutionRequest,
  ExecutionResult,
  ProviderConfig,
  ProviderStatus,
} from '@shared/types';
import {
  findBinary,
  launchInteractiveTerminal,
  makeEvent,
  nowIso,
  readSseStream,
  runCommandCapture,
  spawnCliProcess,
  writeTempPromptFile,
  type EmitEventFn,
  type ProviderAdapter,
  type ProviderContext,
} from './base';

export const antigravityAdapter: ProviderAdapter = {
  id: 'antigravity',

  async checkStatus(config: ProviderConfig, ctx: ProviderContext): Promise<ProviderStatus> {
    const cliPath = await findBinary('agy', config.customCliPath);
    let cliVersion: string | undefined;
    let cliLoggedIn = false;
    let accountLabel: string | undefined;

    if (cliPath) {
      const ver = await runCommandCapture(cliPath, ['--version'], { timeoutMs: 8000 });
      if (ver.code === 0) cliVersion = ver.stdout.trim();
      const agyConfig = path.join(os.homedir(), '.gemini', 'antigravity-cli', 'settings.json');
      if (fs.existsSync(agyConfig)) {
        cliLoggedIn = true;
        accountLabel = 'Antigravity CLI (`agy`)';
      } else {
        cliLoggedIn = true;
        accountLabel = 'Antigravity CLI detectado';
      }
    }

    if (config.mode === 'cli') {
      return {
        id: 'antigravity',
        mode: 'cli',
        connected: Boolean(cliPath && cliLoggedIn),
        cliInstalled: Boolean(cliPath),
        cliPath: cliPath ?? undefined,
        cliVersion,
        cliLoggedIn,
        accountLabel,
        error: cliPath
          ? undefined
          : 'CLI `agy` no encontrado en PATH. Instala Antigravity CLI o cambia a modo API Key (Google AI Studio / Gemini).',
        checkedAt: nowIso(),
      };
    }

    const apiKey = ctx.vault.getApiKey('antigravity');
    if (!apiKey) {
      return {
        id: 'antigravity',
        mode: 'api',
        connected: false,
        cliInstalled: Boolean(cliPath),
        cliPath: cliPath ?? undefined,
        cliVersion,
        cliLoggedIn,
        error: 'Ingresa tu Google AI Studio / Gemini API Key para usar el modo API.',
        checkedAt: nowIso(),
      };
    }

    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
        { signal: AbortSignal.timeout(10000) }
      );
      if (!res.ok) {
        const txt = await res.text();
        return {
          id: 'antigravity',
          mode: 'api',
          connected: false,
          cliInstalled: Boolean(cliPath),
          cliPath: cliPath ?? undefined,
          cliVersion,
          cliLoggedIn,
          error: `Google Gemini API respondió ${res.status}: ${txt.slice(0, 140)}`,
          checkedAt: nowIso(),
        };
      }
      return {
        id: 'antigravity',
        mode: 'api',
        connected: true,
        cliInstalled: Boolean(cliPath),
        cliPath: cliPath ?? undefined,
        cliVersion,
        cliLoggedIn,
        accountLabel: 'Google Gemini API Key',
        checkedAt: nowIso(),
      };
    } catch (err) {
      return {
        id: 'antigravity',
        mode: 'api',
        connected: false,
        cliInstalled: Boolean(cliPath),
        cliPath: cliPath ?? undefined,
        cliVersion,
        cliLoggedIn,
        error: err instanceof Error ? err.message : 'Error conectando con Google Gemini API',
        checkedAt: nowIso(),
      };
    }
  },

  async startOAuthLogin(config: ProviderConfig) {
    const cliPath = await findBinary('agy', config.customCliPath);
    if (!cliPath) {
      return {
        ok: false,
        message: 'No se encontró `agy` en PATH. Puedes instalar Antigravity CLI o usar una Gemini API Key.',
      };
    }
    launchInteractiveTerminal('DopEyes - Antigravity Auth', `"${cliPath}"`);
    return {
      ok: true,
      message: 'Se abrió `agy` en terminal. Completa el login en pantalla y luego presiona "Verificar".',
    };
  },

  async execute(
    req: ExecutionRequest,
    config: ProviderConfig,
    ctx: ProviderContext,
    emit: EmitEventFn
  ): Promise<ExecutionResult> {
    const runId = req.runId ?? crypto.randomUUID();
    let model = req.params?.model || config.model || 'gemini-4-carbon';
    const effort = req.params?.effort || config.effort || 'medium';

    if (config.mode === 'cli') {
      const cliPath = await findBinary('agy', config.customCliPath);
      if (!cliPath) {
        throw new Error('CLI `agy` no encontrado. Instálalo o cambia a modo API Key.');
      }

      emit(
        makeEvent(req, runId, {
          kind: 'status',
          message: `Executing Antigravity CLI (\`agy\` · ${model} · effort: ${effort})...`,
        })
      );
      const historyBlock =
        req.messages && req.messages.length > 0
          ? req.messages.map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`).join('\n\n') + '\n\n'
          : '';
      const fullPrompt = req.systemPrompt
        ? `${req.systemPrompt}\n\n---\n\n${historyBlock}${req.prompt}`
        : `${historyBlock}${req.prompt}`;

      // Avoid Windows command-line length limits (~8191 chars in cmd.exe / 32KB in CreateProcess)
      // and newline truncation by writing large/multiline prompts to a temp file.
      const shouldUsePromptFile = fullPrompt.length > 3500 || /[\r\n]/.test(fullPrompt);
      const tempPrompt = shouldUsePromptFile ? writeTempPromptFile('agy-prompt', fullPrompt) : null;
      const cliPromptArg = tempPrompt
        ? `Read and follow all instructions in "${tempPrompt.filePath}" and respond directly.`
        : fullPrompt;

      return await new Promise<ExecutionResult>((resolve, reject) => {
        let child;
        try {
          child = spawnCliProcess(cliPath, ['-p', cliPromptArg], req.workspaceDir || process.cwd());
        } catch (spawnErr) {
          tempPrompt?.cleanup();
          reject(spawnErr);
          return;
        }
        let output = '';
        let stderr = '';
        let cancelled = false;

        ctx.registerCancel(runId, () => {
          cancelled = true;
          try {
            child.kill();
          } catch {
            // ignore
          }
        });

        child.stdout?.on('data', (chunk: Buffer) => {
          const text = chunk.toString('utf-8');
          output += text;
          emit(makeEvent(req, runId, { kind: 'delta', delta: text }));
        });

        child.stderr?.on('data', (chunk: Buffer) => {
          const text = chunk.toString('utf-8');
          stderr += text;
          emit(makeEvent(req, runId, { kind: 'log', message: text.trim() }));
        });

        child.on('error', (err) => {
          tempPrompt?.cleanup();
          ctx.unregisterCancel(runId);
          reject(err);
        });

        child.on('close', (code) => {
          tempPrompt?.cleanup();
          ctx.unregisterCancel(runId);
          if (cancelled) {
            reject(new Error('Ejecución cancelada por el usuario.'));
            return;
          }
          if (code !== 0 && !output) {
            reject(new Error(stderr.trim() || `Antigravity CLI terminó con código ${code}`));
            return;
          }
          emit(makeEvent(req, runId, { kind: 'done', message: 'Completado con Antigravity CLI' }));
          resolve({ runId, provider: 'antigravity', model, output: output.trim(), artifacts: [] });
        });
      });
    }

    // Google Generative Language API (Gemini SSE streaming)
    const apiKey = ctx.vault.getApiKey('antigravity');
    if (!apiKey) {
      throw new Error('No hay Google/Gemini API Key configurada para Antigravity.');
    }

    const controller = new AbortController();
    ctx.registerCancel(runId, () => controller.abort());
    emit(makeEvent(req, runId, { kind: 'status', message: `Conectando con Google Gemini (${model} · effort: ${effort})...` }));

    try {
      const callGemini = async (targetModel: string, includeThinking: boolean) => {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          targetModel
        )}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;

        const thinkingBudgetMap: Record<string, number> = {
          low: 1024,
          medium: 4096,
          high: 12288,
          xhigh: 24576,
          max: 32768,
        };
        const contents: Array<{ role: string; parts: Array<{ text: string }> }> = [];
        if (req.messages && req.messages.length > 0) {
          for (const m of req.messages) {
            contents.push({
              role: m.role === 'assistant' ? 'model' : 'user',
              parts: [{ text: m.content }],
            });
          }
        }
        contents.push({ role: 'user', parts: [{ text: req.prompt }] });

        const body: Record<string, unknown> = {
          contents,
        };
        if (includeThinking) {
          body.generationConfig = {
            thinkingConfig: {
              thinkingBudget: thinkingBudgetMap[effort] ?? 4096,
            },
          };
        }
        if (req.systemPrompt) {
          body.systemInstruction = { parts: [{ text: req.systemPrompt }] };
        }

        return fetch(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
      };

      let res = await callGemini(model, true);
      // Graceful fallback if thinkingConfig isn't supported or model returned 404
      if (res.status === 400) {
        res = await callGemini(model, false);
      }
      if (res.status === 404 && model !== 'gemini-3.1-pro-preview') {
        emit(
          makeEvent(req, runId, {
            kind: 'log',
            message: `Modelo ${model} no disponible (404), reintentando con gemini-3.1-pro-preview...`,
          })
        );
        model = 'gemini-3.1-pro-preview';
        res = await callGemini(model, true);
        if (res.status === 400) res = await callGemini(model, false);
      }

      if (!res.ok) {
        const errTxt = await res.text();
        throw new Error(`Gemini API (${res.status}): ${errTxt.slice(0, 340)}`);
      }

      let output = '';
      let inputTok = 0;
      let outputTok = 0;
      await readSseStream(
        res,
        (data) => {
          try {
            const parsed = JSON.parse(data) as {
              candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
              usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
            };
            if (parsed.usageMetadata) {
              inputTok = parsed.usageMetadata.promptTokenCount ?? inputTok;
              outputTok = parsed.usageMetadata.candidatesTokenCount ?? outputTok;
            }
            const parts = parsed.candidates?.[0]?.content?.parts ?? [];
            for (const part of parts) {
              if (part.text) {
                output += part.text;
                emit(makeEvent(req, runId, { kind: 'delta', delta: part.text }));
              }
            }
          } catch {
            // ignore
          }
        },
        controller.signal
      );

      emit(makeEvent(req, runId, { kind: 'done', message: 'Completado con Google Gemini API' }));
      return {
        runId,
        provider: 'antigravity',
        model,
        effort,
        output,
        artifacts: [],
        usageTokens: { input: inputTok, output: outputTok },
      };
    } finally {
      ctx.unregisterCancel(runId);
    }
  },
};
