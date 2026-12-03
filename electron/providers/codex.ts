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
  type EmitEventFn,
  type ProviderAdapter,
  type ProviderContext,
} from './base';

export const codexAdapter: ProviderAdapter = {
  id: 'codex',

  async checkStatus(config: ProviderConfig, ctx: ProviderContext): Promise<ProviderStatus> {
    const cliPath = await findBinary('codex', config.customCliPath);
    let cliVersion: string | undefined;
    let cliLoggedIn = false;
    let accountLabel: string | undefined;

    if (cliPath) {
      const ver = await runCommandCapture(cliPath, ['--version'], { timeoutMs: 8000 });
      if (ver.code === 0) cliVersion = ver.stdout.trim();

      const loginStatus = await runCommandCapture(cliPath, ['login', 'status'], { timeoutMs: 8000 });
      const combined = `${loginStatus.stdout} ${loginStatus.stderr}`.trim();
      const authFile = path.join(os.homedir(), '.codex', 'auth.json');

      if (loginStatus.code === 0 && /logged in|chatgpt|api key/i.test(combined)) {
        cliLoggedIn = true;
        accountLabel = combined.slice(0, 80);
      } else if (fs.existsSync(authFile)) {
        cliLoggedIn = true;
        accountLabel = 'Sesión local (~/.codex/auth.json)';
      }
    }

    if (config.mode === 'cli') {
      return {
        id: 'codex',
        mode: 'cli',
        connected: Boolean(cliPath && cliLoggedIn),
        cliInstalled: Boolean(cliPath),
        cliPath: cliPath ?? undefined,
        cliVersion,
        cliLoggedIn,
        accountLabel,
        error: !cliPath
          ? 'Codex CLI no instalado. Puedes instalarlo en 1 clic (`npm i -g @openai/codex`) o usar API Key.'
          : cliLoggedIn
            ? undefined
            : 'Codex CLI instalado, falta iniciar sesión con ChatGPT Plus/Pro (`codex login`).',
        checkedAt: nowIso(),
      };
    }

    const apiKey = ctx.vault.getApiKey('codex');
    if (!apiKey) {
      return {
        id: 'codex',
        mode: 'api',
        connected: false,
        cliInstalled: Boolean(cliPath),
        cliPath: cliPath ?? undefined,
        cliVersion,
        cliLoggedIn,
        error: 'Ingresa tu OpenAI API Key para el modo API.',
        checkedAt: nowIso(),
      };
    }

    try {
      const res = await fetch('https://api.openai.com/v1/models', {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) {
        const txt = await res.text();
        return {
          id: 'codex',
          mode: 'api',
          connected: false,
          cliInstalled: Boolean(cliPath),
          cliPath: cliPath ?? undefined,
          cliVersion,
          cliLoggedIn,
          error: `OpenAI API respondió ${res.status}: ${txt.slice(0, 140)}`,
          checkedAt: nowIso(),
        };
      }
      return {
        id: 'codex',
        mode: 'api',
        connected: true,
        cliInstalled: Boolean(cliPath),
        cliPath: cliPath ?? undefined,
        cliVersion,
        cliLoggedIn,
        accountLabel: 'OpenAI API Key',
        checkedAt: nowIso(),
      };
    } catch (err) {
      return {
        id: 'codex',
        mode: 'api',
        connected: false,
        cliInstalled: Boolean(cliPath),
        cliPath: cliPath ?? undefined,
        cliVersion,
        cliLoggedIn,
        error: err instanceof Error ? err.message : 'Error conectando con OpenAI API',
        checkedAt: nowIso(),
      };
    }
  },

  async startOAuthLogin(config: ProviderConfig) {
    const cliPath = await findBinary('codex', config.customCliPath);
    if (!cliPath) {
      return {
        ok: false,
        message: 'Codex CLI no está instalado. Haz clic en "Instalar CLI" primero.',
      };
    }
    launchInteractiveTerminal('DopEyes - Codex Auth', `"${cliPath}" login`);
    return {
      ok: true,
      message: 'Se abrió una terminal con `codex login`. Inicia sesión con tu cuenta ChatGPT y presiona "Verificar".',
    };
  },

  async logoutCli(config: ProviderConfig) {
    const cliPath = await findBinary('codex', config.customCliPath);
    if (!cliPath) return { ok: false, message: 'CLI no instalado.' };
    const res = await runCommandCapture(cliPath, ['logout']);
    return {
      ok: res.code === 0,
      message: res.code === 0 ? 'Sesión de Codex cerrada.' : res.stderr || res.stdout,
    };
  },

  async installCli() {
    launchInteractiveTerminal('DopEyes - Instalar Codex CLI', 'npm install -g @openai/codex');
    return {
      ok: true,
      message: 'Se abrió la instalación de `@openai/codex`. Al terminar, presiona "Verificar".',
    };
  },

  async execute(
    req: ExecutionRequest,
    config: ProviderConfig,
    ctx: ProviderContext,
    emit: EmitEventFn
  ): Promise<ExecutionResult> {
    const runId = req.runId ?? crypto.randomUUID();
    const model = req.params?.model || config.model || 'gpt-6.2-sol';
    const effort = req.params?.effort || config.effort || 'medium';

    if (config.mode === 'cli') {
      const cliPath = await findBinary('codex', config.customCliPath);
      if (!cliPath) {
        throw new Error('Codex CLI no encontrado. Instálalo o cambia a modo API Key.');
      }

      emit(makeEvent(req, runId, { kind: 'status', message: `Ejecutando OpenAI Codex CLI (${model} · effort: ${effort})...` }));

      const fullPrompt = req.systemPrompt
        ? `${req.systemPrompt}\n\n---\n\n${req.prompt}`
        : req.prompt;

      return await new Promise<ExecutionResult>((resolve, reject) => {
        const cliEffort = effort === 'max' ? 'high' : effort === 'xhigh' ? 'high' : effort;
        const cliArgs = ['exec', '--skip-git-repo-check', '-c', `model_reasoning_effort=${cliEffort}`];
        if (req.blenderMcp) {
          cliArgs.push(
            '-c',
            `mcp_servers.blender.command=${JSON.stringify(req.blenderMcp.command)}`,
            '-c',
            `mcp_servers.blender.args=${JSON.stringify(req.blenderMcp.args)}`,
            '-c',
            `mcp_servers.blender.env.BLENDER_HOST=${JSON.stringify(req.blenderMcp.host)}`,
            '-c',
            `mcp_servers.blender.env.BLENDER_PORT=${JSON.stringify(String(req.blenderMcp.port))}`
          );
        }
        if (model) cliArgs.push('-m', model);
        cliArgs.push('-');
        const child = spawnCliProcess(
          cliPath,
          cliArgs,
          req.workspaceDir || process.cwd()
        );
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

        child.stdin?.on('error', () => {
          // Ignore EPIPE if process exits before consuming stdin
        });
        child.stdin?.write(fullPrompt);
        child.stdin?.end();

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
          ctx.unregisterCancel(runId);
          reject(err);
        });

        child.on('close', (code) => {
          ctx.unregisterCancel(runId);
          if (cancelled) {
            reject(new Error('Ejecución cancelada por el usuario.'));
            return;
          }
          if (code !== 0 && !output) {
            reject(new Error(stderr.trim() || `Codex CLI terminó con código ${code}`));
            return;
          }
          emit(makeEvent(req, runId, { kind: 'done', message: 'Completado con Codex CLI' }));
          resolve({ runId, provider: 'codex', model, effort, output: output.trim(), artifacts: [] });
        });
      });
    }

    // OpenAI Chat Completions API (SSE streaming)
    const apiKey = ctx.vault.getApiKey('codex');
    if (!apiKey) {
      throw new Error('No hay OpenAI API Key configurada.');
    }

    const controller = new AbortController();
    ctx.registerCancel(runId, () => controller.abort());
    emit(makeEvent(req, runId, { kind: 'status', message: `Conectando con OpenAI (${model})...` }));

    try {
      const messages: Array<{ role: string; content: string }> = [];
      if (req.systemPrompt) messages.push({ role: 'system', content: req.systemPrompt });
      if (req.messages && req.messages.length > 0) {
        for (const m of req.messages) {
          messages.push({ role: m.role, content: m.content });
        }
      }
      messages.push({ role: 'user', content: req.prompt });

      const apiEffort = effort === 'xhigh' || effort === 'max' ? 'high' : effort;
      const bodyPayload: Record<string, unknown> = {
        model,
        stream: true,
        stream_options: { include_usage: true },
        messages,
      };
      if (/^(o\d|gpt-6)/i.test(model)) {
        bodyPayload.reasoning_effort = apiEffort;
      }

      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(bodyPayload),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errTxt = await res.text();
        throw new Error(`OpenAI API (${res.status}): ${errTxt.slice(0, 300)}`);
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

      emit(makeEvent(req, runId, { kind: 'done', message: 'Completado con OpenAI API' }));
      return {
        runId,
        provider: 'codex',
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
