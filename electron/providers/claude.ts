import crypto from 'node:crypto';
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

export const claudeAdapter: ProviderAdapter = {
  id: 'claude',

  async checkStatus(config: ProviderConfig, ctx: ProviderContext): Promise<ProviderStatus> {
    const cliPath = await findBinary('claude', config.customCliPath);
    let cliVersion: string | undefined;
    let cliLoggedIn = false;
    let accountLabel: string | undefined;
    let cliError: string | undefined;

    if (cliPath) {
      const ver = await runCommandCapture(cliPath, ['--version'], { timeoutMs: 8000 });
      if (ver.code === 0) {
        cliVersion = ver.stdout.trim();
      }
      const auth = await runCommandCapture(cliPath, ['auth', 'status'], { timeoutMs: 10000 });
      const rawJson = (auth.stdout || auth.stderr).trim();
      try {
        const jsonStart = rawJson.indexOf('{');
        const parsed = JSON.parse(jsonStart >= 0 ? rawJson.slice(jsonStart) : rawJson) as {
          loggedIn?: boolean;
          authMethod?: string;
          email?: string;
          subscriptionType?: string;
        };
        cliLoggedIn = Boolean(parsed.loggedIn);
        if (cliLoggedIn) {
          accountLabel =
            parsed.email ||
            parsed.subscriptionType ||
            `Claude OAuth (${parsed.authMethod || 'suscripción'})`;
        } else {
          cliError = 'Claude Code instalado, falta iniciar sesión con tu suscripción.';
        }
      } catch {
        cliLoggedIn = auth.code === 0 && /logged\s*in|authenticated/i.test(rawJson);
        if (!cliLoggedIn) {
          cliError = 'No se detectó sesión activa en Claude CLI.';
        }
      }
    }

    if (config.mode === 'cli') {
      return {
        id: 'claude',
        mode: 'cli',
        connected: Boolean(cliPath && cliLoggedIn),
        cliInstalled: Boolean(cliPath),
        cliPath: cliPath ?? undefined,
        cliVersion,
        cliLoggedIn,
        accountLabel,
        error: !cliPath
          ? 'Claude Code CLI no encontrado. Instálalo o cambia a modo API Key.'
          : cliLoggedIn
            ? undefined
            : cliError,
        checkedAt: nowIso(),
      };
    }

    // API Key mode
    const apiKey = ctx.vault.getApiKey('claude');
    if (!apiKey) {
      return {
        id: 'claude',
        mode: 'api',
        connected: false,
        cliInstalled: Boolean(cliPath),
        cliPath: cliPath ?? undefined,
        cliVersion,
        cliLoggedIn,
        error: 'Ingresa tu Anthropic API Key para usar el modo API.',
        checkedAt: nowIso(),
      };
    }

    try {
      const res = await fetch('https://api.anthropic.com/v1/models', {
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) {
        const txt = await res.text();
        return {
          id: 'claude',
          mode: 'api',
          connected: false,
          cliInstalled: Boolean(cliPath),
          cliPath: cliPath ?? undefined,
          cliVersion,
          cliLoggedIn,
          error: `Anthropic API respondió ${res.status}: ${txt.slice(0, 140)}`,
          checkedAt: nowIso(),
        };
      }
      return {
        id: 'claude',
        mode: 'api',
        connected: true,
        cliInstalled: Boolean(cliPath),
        cliPath: cliPath ?? undefined,
        cliVersion,
        cliLoggedIn,
        accountLabel: 'Anthropic API Key',
        checkedAt: nowIso(),
      };
    } catch (err) {
      return {
        id: 'claude',
        mode: 'api',
        connected: false,
        cliInstalled: Boolean(cliPath),
        cliPath: cliPath ?? undefined,
        cliVersion,
        cliLoggedIn,
        error: err instanceof Error ? err.message : 'Error conectando con Anthropic API',
        checkedAt: nowIso(),
      };
    }
  },

  async startOAuthLogin(config: ProviderConfig) {
    const cliPath = await findBinary('claude', config.customCliPath);
    if (!cliPath) {
      return {
        ok: false,
        message: 'No se encontró el binario `claude`. Instálalo primero.',
      };
    }
    launchInteractiveTerminal('DopEyes - Claude Auth', `"${cliPath}" auth login`);
    return {
      ok: true,
      message:
        'Se abrió una terminal con `claude auth login`. Completa el login en tu navegador y luego presiona "Verificar".',
    };
  },

  async logoutCli(config: ProviderConfig) {
    const cliPath = await findBinary('claude', config.customCliPath);
    if (!cliPath) return { ok: false, message: 'CLI no instalado.' };
    const res = await runCommandCapture(cliPath, ['auth', 'logout']);
    return {
      ok: res.code === 0,
      message: res.code === 0 ? 'Sesión de Claude CLI cerrada.' : res.stderr || res.stdout,
    };
  },

  async installCli() {
    launchInteractiveTerminal(
      'DopEyes - Instalar Claude Code',
      'npm install -g @anthropic-ai/claude-code'
    );
    return {
      ok: true,
      message: 'Instalación iniciada en terminal. Cuando finalice, presiona "Verificar".',
    };
  },

  async execute(
    req: ExecutionRequest,
    config: ProviderConfig,
    ctx: ProviderContext,
    emit: EmitEventFn
  ): Promise<ExecutionResult> {
    const runId = req.runId ?? crypto.randomUUID();
    const model = req.params?.model || config.model || 'claude-sonnet-5-5';
    const effort = req.params?.effort || config.effort || 'medium';

    if (config.mode === 'cli') {
      const cliPath = await findBinary('claude', config.customCliPath);
      if (!cliPath) {
        throw new Error('Claude CLI no encontrado. Instálalo o cambia a modo API Key.');
      }

      emit(makeEvent(req, runId, { kind: 'status', message: `Ejecutando Claude Code CLI (${model} · effort: ${effort})...` }));

      const args = ['-p', '--output-format', 'stream-json', '--verbose'];
      if (model) {
        args.push('--model', model);
      }
      if (effort) {
        args.push('--effort', effort);
      }
      if (req.mcpConfigPath) {
        args.push('--mcp-config', req.mcpConfigPath);
      }
      const tempSystemPrompt = req.systemPrompt
        ? writeTempPromptFile('claude-sys', req.systemPrompt)
        : null;
      if (tempSystemPrompt) {
        args.push('--append-system-prompt-file', tempSystemPrompt.filePath);
      }

      return await new Promise<ExecutionResult>((resolve, reject) => {
        let child;
        try {
          child = spawnCliProcess(cliPath, args, req.workspaceDir || process.cwd());
        } catch (spawnErr) {
          tempSystemPrompt?.cleanup();
          reject(spawnErr);
          return;
        }
        let output = '';
        let stderr = '';
        let lineBuffer = '';
        let cancelled = false;
        let usageTokens: { input: number; output: number; costUsd?: number } | undefined;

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
        child.stdin?.write(req.prompt);
        child.stdin?.end();

        const processLine = (line: string) => {
          const trimmed = line.trim();
          if (!trimmed) return;
          try {
            const parsed = JSON.parse(trimmed) as Record<string, unknown>;
            if (parsed.type === 'assistant' && parsed.message) {
              const msg = parsed.message as { content?: Array<{ type: string; text?: string; name?: string }> };
              for (const block of msg.content ?? []) {
                if (block.type === 'text' && block.text) {
                  // Only emit new suffix if cumulative or direct chunk
                  if (block.text.startsWith(output)) {
                    const delta = block.text.slice(output.length);
                    if (delta) {
                      output = block.text;
                      emit(makeEvent(req, runId, { kind: 'delta', delta }));
                    }
                  } else {
                    output += block.text;
                    emit(makeEvent(req, runId, { kind: 'delta', delta: block.text }));
                  }
                } else if (block.type === 'tool_use' && block.name) {
                  emit(makeEvent(req, runId, { kind: 'tool', message: `Herramienta Claude: ${block.name}` }));
                }
              }
            } else if (parsed.type === 'result') {
              if (typeof parsed.result === 'string' && !output) {
                output = parsed.result;
                emit(makeEvent(req, runId, { kind: 'delta', delta: parsed.result }));
              }
              const u = parsed.usage as { input_tokens?: number; output_tokens?: number } | undefined;
              if (u && (u.input_tokens || u.output_tokens)) {
                usageTokens = {
                  input: u.input_tokens ?? 0,
                  output: u.output_tokens ?? 0,
                  costUsd: typeof parsed.total_cost_usd === 'number' ? parsed.total_cost_usd : undefined,
                };
              }
            } else if (parsed.type === 'error' || parsed.is_error) {
              const errMsg =
                typeof parsed.result === 'string'
                  ? parsed.result
                  : typeof parsed.error === 'string'
                    ? parsed.error
                    : JSON.stringify(parsed);
              stderr += errMsg;
            }
          } catch {
            // Plain text fallback line
            output += (output ? '\n' : '') + trimmed;
            emit(makeEvent(req, runId, { kind: 'delta', delta: trimmed + '\n' }));
          }
        };

        child.stdout?.on('data', (chunk: Buffer) => {
          lineBuffer += chunk.toString('utf-8');
          const lines = lineBuffer.split(/\r?\n/);
          lineBuffer = lines.pop() ?? '';
          for (const line of lines) processLine(line);
        });

        child.stderr?.on('data', (chunk: Buffer) => {
          const txt = chunk.toString('utf-8');
          stderr += txt;
          emit(makeEvent(req, runId, { kind: 'log', message: txt.trim() }));
        });

        child.on('error', (err) => {
          tempSystemPrompt?.cleanup();
          ctx.unregisterCancel(runId);
          reject(err);
        });

        child.on('close', (code) => {
          tempSystemPrompt?.cleanup();
          ctx.unregisterCancel(runId);
          if (lineBuffer.trim()) processLine(lineBuffer);
          if (cancelled) {
            reject(new Error('Ejecución cancelada por el usuario.'));
            return;
          }
          if (code !== 0 && !output) {
            reject(
              new Error(
                stderr.trim() || `Claude CLI terminó con código ${code}. Verifica tu sesión OAuth.`
              )
            );
            return;
          }
          emit(makeEvent(req, runId, { kind: 'done', message: 'Completado con Claude CLI' }));
          resolve({ runId, provider: 'claude', model, effort, output: output.trim(), artifacts: [], usageTokens });
        });
      });
    }

    // Direct Anthropic Messages API (SSE streaming)
    const apiKey = ctx.vault.getApiKey('claude');
    if (!apiKey) {
      throw new Error('No hay Anthropic API Key configurada.');
    }

    const controller = new AbortController();
    ctx.registerCancel(runId, () => controller.abort());
    emit(makeEvent(req, runId, { kind: 'status', message: `Conectando con Anthropic (${model} · effort: ${effort})...` }));

    try {
      const budgetMap: Record<string, number> = {
        high: 4096,
        xhigh: 10000,
        max: 16000,
      };
      const apiMessages: Array<{ role: string; content: string }> = [];
      if (req.messages && req.messages.length > 0) {
        for (const m of req.messages) {
          apiMessages.push({ role: m.role, content: m.content });
        }
      }
      apiMessages.push({ role: 'user', content: req.prompt });

      const reqBody: Record<string, unknown> = {
        model,
        max_tokens: effort === 'max' ? 24000 : effort === 'xhigh' ? 16000 : 8192,
        stream: true,
        system: req.systemPrompt || undefined,
        messages: apiMessages,
      };
      if (budgetMap[effort]) {
        reqBody.thinking = { type: 'enabled', budget_tokens: budgetMap[effort] };
      }

      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify(reqBody),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errTxt = await res.text();
        throw new Error(`Anthropic API (${res.status}): ${errTxt.slice(0, 300)}`);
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
              type?: string;
              delta?: { type?: string; text?: string };
              message?: { usage?: { input_tokens?: number } };
              usage?: { output_tokens?: number };
            };
            if (parsed.type === 'message_start' && parsed.message?.usage?.input_tokens) {
              inputTok = parsed.message.usage.input_tokens;
            } else if (parsed.type === 'message_delta' && parsed.usage?.output_tokens) {
              outputTok = parsed.usage.output_tokens;
            } else if (parsed.type === 'content_block_delta' && parsed.delta?.text) {
              output += parsed.delta.text;
              emit(makeEvent(req, runId, { kind: 'delta', delta: parsed.delta.text }));
            }
          } catch {
            // ignore non-json SSE keepalives
          }
        },
        controller.signal
      );

      emit(makeEvent(req, runId, { kind: 'done', message: 'Completado con Anthropic API' }));
      return {
        runId,
        provider: 'claude',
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
