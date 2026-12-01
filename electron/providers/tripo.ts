import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  Artifact,
  ExecutionRequest,
  ExecutionResult,
  ProviderConfig,
  ProviderStatus,
} from '@shared/types';
import {
  makeEvent,
  nowIso,
  type EmitEventFn,
  type ProviderAdapter,
  type ProviderContext,
} from './base';

const TRIPO_BASE = 'https://api.tripo3d.ai/v2/openapi';

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Cancelado por el usuario.'));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new Error('Cancelado por el usuario.'));
      },
      { once: true }
    );
  });
}

function sanitizeFilename(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42) || 'model';
}

export const tripoAdapter: ProviderAdapter = {
  id: 'tripo',

  async checkStatus(_config: ProviderConfig, ctx: ProviderContext): Promise<ProviderStatus> {
    const apiKey = ctx.vault.getApiKey('tripo');
    if (!apiKey) {
      return {
        id: 'tripo',
        mode: 'api',
        connected: false,
        cliInstalled: false,
        error: 'Ingresa tu Tripo3D API Key (`tsk_...`) para generar modelos 3D.',
        checkedAt: nowIso(),
      };
    }

    try {
      const res = await fetch(`${TRIPO_BASE}/user/balance`, {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(10000),
      });
      const json = (await res.json()) as {
        code?: number;
        message?: string;
        data?: { balance?: number; frozen?: number };
      };
      if (!res.ok || (json.code !== undefined && json.code !== 0)) {
        return {
          id: 'tripo',
          mode: 'api',
          connected: false,
          cliInstalled: false,
          error: json.message || `Tripo API respondió ${res.status}`,
          checkedAt: nowIso(),
        };
      }
      const balance = json.data?.balance ?? 0;
      const frozen = json.data?.frozen ?? 0;
      return {
        id: 'tripo',
        mode: 'api',
        connected: true,
        cliInstalled: false,
        accountLabel: 'Tripo3D OpenAPI v2',
        quotaLabel: `${balance} créditos disponibles${frozen ? ` (${frozen} en uso)` : ''}`,
        checkedAt: nowIso(),
      };
    } catch (err) {
      return {
        id: 'tripo',
        mode: 'api',
        connected: false,
        cliInstalled: false,
        error: err instanceof Error ? err.message : 'Error conectando con Tripo3D',
        checkedAt: nowIso(),
      };
    }
  },

  async execute(
    req: ExecutionRequest,
    config: ProviderConfig,
    ctx: ProviderContext,
    emit: EmitEventFn
  ): Promise<ExecutionResult> {
    const runId = req.runId ?? crypto.randomUUID();
    const apiKey = ctx.vault.getApiKey('tripo');
    if (!apiKey) {
      throw new Error('No hay Tripo3D API Key configurada.');
    }

    const controller = new AbortController();
    ctx.registerCancel(runId, () => controller.abort());

    try {
      const modelVersion = req.params?.modelVersion || req.params?.model || config.model || 'v3.1-20260211';
      let taskPayload: Record<string, unknown>;

      if (req.taskType === 'image_to_3d' && req.params?.imagePath) {
        emit(makeEvent(req, runId, { kind: 'status', message: 'Subiendo imagen de referencia a Tripo3D...' }));
        const imgPath = req.params.imagePath;
        const imgBuf = fs.readFileSync(imgPath);
        const ext = path.extname(imgPath).replace('.', '').toLowerCase() || 'png';
        const form = new FormData();
        form.append('file', new Blob([imgBuf], { type: `image/${ext === 'jpg' ? 'jpeg' : ext}` }), path.basename(imgPath));

        const upRes = await fetch(`${TRIPO_BASE}/upload`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}` },
          body: form,
          signal: controller.signal,
        });
        const upJson = (await upRes.json()) as {
          code?: number;
          message?: string;
          data?: { image_token?: string };
        };
        if (!upRes.ok || !upJson.data?.image_token) {
          throw new Error(upJson.message || `Error subiendo imagen a Tripo (${upRes.status})`);
        }
        taskPayload = {
          type: 'image_to_model',
          model_version: modelVersion,
          file: {
            type: ext,
            file_token: upJson.data.image_token,
          },
        };
      } else {
        taskPayload = {
          type: 'text_to_model',
          model_version: modelVersion,
          prompt: req.prompt.slice(0, 1000),
        };
      }

      emit(makeEvent(req, runId, { kind: 'status', message: 'Creando tarea 3D en Tripo3D...' }));
      const createRes = await fetch(`${TRIPO_BASE}/task`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(taskPayload),
        signal: controller.signal,
      });

      const createJson = (await createRes.json()) as {
        code?: number;
        message?: string;
        data?: { task_id?: string };
      };
      if (!createRes.ok || !createJson.data?.task_id) {
        throw new Error(createJson.message || `Tripo rechazó la tarea (${createRes.status})`);
      }

      const taskId = createJson.data.task_id;
      emit(makeEvent(req, runId, { kind: 'log', message: `Tripo task_id: ${taskId}` }));
      emit(makeEvent(req, runId, { kind: 'progress', progress: 5, message: 'En cola en Tripo3D...' }));

      interface TripoTaskData {
        status?: string;
        progress?: number;
        output?: {
          pbr_model?: string;
          model?: string;
          base_model?: string;
          rendered_image?: string;
        };
        result?: {
          pbr_model?: { url?: string };
          model?: { url?: string };
          rendered_image?: { url?: string };
        };
      }

      let taskData: TripoTaskData | null = null;

      for (let attempt = 0; attempt < 180; attempt++) {
        await sleep(2500, controller.signal);
        const pollRes = await fetch(`${TRIPO_BASE}/task/${encodeURIComponent(taskId)}`, {
          headers: { Authorization: `Bearer ${apiKey}` },
          signal: controller.signal,
        });
        const pollJson = (await pollRes.json()) as { data?: TripoTaskData; message?: string };
        taskData = pollJson.data ?? null;
        const st = taskData?.status ?? 'running';
        const pct = typeof taskData?.progress === 'number' ? taskData.progress : Math.min(95, 10 + attempt * 3);

        emit(
          makeEvent(req, runId, {
            kind: 'progress',
            progress: pct,
            message: `Tripo3D (${st}): ${pct}%`,
          })
        );

        if (st === 'success') break;
        if (st === 'failed' || st === 'cancelled' || st === 'banned' || st === 'expired') {
          throw new Error(`La tarea de Tripo3D terminó con estado: ${st}`);
        }
      }

      const modelUrl =
        taskData?.output?.pbr_model ||
        taskData?.output?.model ||
        taskData?.output?.base_model ||
        taskData?.result?.pbr_model?.url ||
        taskData?.result?.model?.url;

      if (!modelUrl) {
        throw new Error('Tripo3D completó la tarea pero no devolvió URL de modelo .glb.');
      }

      const outDir = ctx.store.ensureArtifactSubdir('tripo');
      const slug = sanitizeFilename(req.prompt);
      const glbPath = path.join(outDir, `${slug}-${taskId.slice(0, 8)}.glb`);

      emit(makeEvent(req, runId, { kind: 'status', message: 'Descargando modelo .glb localmente...' }));
      const dlRes = await fetch(modelUrl, { signal: controller.signal });
      if (!dlRes.ok) throw new Error(`No se pudo descargar el modelo .glb (${dlRes.status})`);
      const glbBuf = Buffer.from(await dlRes.arrayBuffer());
      fs.writeFileSync(glbPath, glbBuf);

      // Optional preview image download
      let previewAssetUrl: string | undefined;
      const previewRemote = taskData?.output?.rendered_image || taskData?.result?.rendered_image?.url;
      if (previewRemote) {
        try {
          const prevRes = await fetch(previewRemote, { signal: controller.signal });
          if (prevRes.ok) {
            const prevPath = path.join(outDir, `${slug}-${taskId.slice(0, 8)}.webp`);
            fs.writeFileSync(prevPath, Buffer.from(await prevRes.arrayBuffer()));
            previewAssetUrl = ctx.store.toAssetUrl(prevPath);
          }
        } catch {
          // preview is optional
        }
      }

      const artifact: Artifact = {
        id: crypto.randomUUID(),
        type: 'model3d',
        title: `3D: ${req.prompt.slice(0, 60)}`,
        provider: 'tripo',
        missionId: req.missionId,
        stepId: req.stepId,
        filePath: glbPath,
        assetUrl: ctx.store.toAssetUrl(glbPath),
        previewUrl: previewAssetUrl,
        mimeType: 'model/gltf-binary',
        createdAt: nowIso(),
        metadata: {
          taskId,
          modelVersion,
          bytes: glbBuf.length,
        },
      };

      ctx.store.addArtifact(artifact);
      emit(makeEvent(req, runId, { kind: 'artifact', artifact }));
      emit(makeEvent(req, runId, { kind: 'progress', progress: 100, message: 'Modelo 3D listo' }));
      emit(makeEvent(req, runId, { kind: 'done', message: `Modelo guardado en ${glbPath}` }));

      const outputSummary = `Modelo 3D generado con Tripo3D (${modelVersion}).\nArchivo local: ${glbPath}\nTamaño: ${(glbBuf.length / (1024 * 1024)).toFixed(2)} MB\nTask ID: ${taskId}`;
      return {
        runId,
        provider: 'tripo',
        model: modelVersion,
        output: outputSummary,
        artifacts: [artifact],
      };
    } finally {
      ctx.unregisterCancel(runId);
    }
  },
};
