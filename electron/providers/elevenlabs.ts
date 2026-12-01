import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  Artifact,
  ElevenLabsVoice,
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

const ELEVEN_BASE = 'https://api.elevenlabs.io/v1';
const DEFAULT_VOICE_ID = '21m00Tcm4TlvDq8ikWAM'; // Rachel (standard fallback)

function sanitizeName(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'audio';
}

export async function fetchElevenLabsVoices(apiKey: string): Promise<ElevenLabsVoice[]> {
  const res = await fetch(`${ELEVEN_BASE}/voices`, {
    headers: { 'xi-api-key': apiKey },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) {
    throw new Error(`ElevenLabs /voices respondió ${res.status}`);
  }
  const json = (await res.json()) as { voices?: ElevenLabsVoice[] };
  return json.voices ?? [];
}

export const elevenLabsAdapter: ProviderAdapter = {
  id: 'elevenlabs',

  async checkStatus(_config: ProviderConfig, ctx: ProviderContext): Promise<ProviderStatus> {
    const apiKey = ctx.vault.getApiKey('elevenlabs');
    if (!apiKey) {
      return {
        id: 'elevenlabs',
        mode: 'api',
        connected: false,
        cliInstalled: false,
        error: 'Ingresa tu ElevenLabs API Key para generar voces y efectos de sonido.',
        checkedAt: nowIso(),
      };
    }

    try {
      const res = await fetch(`${ELEVEN_BASE}/user/subscription`, {
        headers: { 'xi-api-key': apiKey },
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) {
        const txt = await res.text();
        return {
          id: 'elevenlabs',
          mode: 'api',
          connected: false,
          cliInstalled: false,
          error: `ElevenLabs API respondió ${res.status}: ${txt.slice(0, 140)}`,
          checkedAt: nowIso(),
        };
      }
      const sub = (await res.json()) as {
        tier?: string;
        character_count?: number;
        character_limit?: number;
        status?: string;
      };
      const used = sub.character_count ?? 0;
      const limit = sub.character_limit ?? 0;
      const remaining = Math.max(0, limit - used);
      return {
        id: 'elevenlabs',
        mode: 'api',
        connected: true,
        cliInstalled: false,
        accountLabel: `Plan ${sub.tier || 'ElevenLabs'}`,
        quotaLabel: limit
          ? `${remaining.toLocaleString()} / ${limit.toLocaleString()} caracteres disponibles`
          : undefined,
        checkedAt: nowIso(),
      };
    } catch (err) {
      return {
        id: 'elevenlabs',
        mode: 'api',
        connected: false,
        cliInstalled: false,
        error: err instanceof Error ? err.message : 'Error conectando con ElevenLabs',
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
    const apiKey = ctx.vault.getApiKey('elevenlabs');
    if (!apiKey) {
      throw new Error('No hay ElevenLabs API Key configurada.');
    }

    const controller = new AbortController();
    ctx.registerCancel(runId, () => controller.abort());

    try {
      const isSfx = req.taskType === 'sfx';
      let audioBuffer: Buffer;
      let label: string;

      if (isSfx) {
        emit(makeEvent(req, runId, { kind: 'status', message: 'Generando efecto de sonido (SFX) en ElevenLabs...' }));
        emit(makeEvent(req, runId, { kind: 'progress', progress: 30, message: 'Sintetizando SFX...' }));
        const res = await fetch(`${ELEVEN_BASE}/sound-generation`, {
          method: 'POST',
          headers: {
            'xi-api-key': apiKey,
            'content-type': 'application/json',
            accept: 'audio/mpeg',
          },
          body: JSON.stringify({
            text: req.prompt,
            duration_seconds: req.params?.durationSeconds ?? undefined,
          }),
          signal: controller.signal,
        });
        if (!res.ok) {
          const errTxt = await res.text();
          throw new Error(`ElevenLabs SFX (${res.status}): ${errTxt.slice(0, 260)}`);
        }
        audioBuffer = Buffer.from(await res.arrayBuffer());
        label = `SFX: ${req.prompt.slice(0, 55)}`;
      } else {
        const voiceId = req.params?.voiceId || config.extra?.defaultVoiceId || DEFAULT_VOICE_ID;
        const modelId = req.params?.model || config.model || 'eleven_v3';
        emit(makeEvent(req, runId, { kind: 'status', message: `Generando voz con ElevenLabs (${modelId})...` }));
        emit(makeEvent(req, runId, { kind: 'progress', progress: 35, message: 'Sintetizando voz...' }));

        const res = await fetch(`${ELEVEN_BASE}/text-to-speech/${encodeURIComponent(voiceId)}`, {
          method: 'POST',
          headers: {
            'xi-api-key': apiKey,
            'content-type': 'application/json',
            accept: 'audio/mpeg',
          },
          body: JSON.stringify({
            text: req.prompt,
            model_id: modelId,
            voice_settings: {
              stability: req.params?.stability ?? 0.5,
              similarity_boost: req.params?.similarityBoost ?? 0.75,
            },
          }),
          signal: controller.signal,
        });
        if (!res.ok) {
          const errTxt = await res.text();
          throw new Error(`ElevenLabs TTS (${res.status}): ${errTxt.slice(0, 260)}`);
        }
        audioBuffer = Buffer.from(await res.arrayBuffer());
        label = `Voz${req.params?.voiceName ? ` (${req.params.voiceName})` : ''}: ${req.prompt.slice(0, 50)}`;
      }

      const outDir = ctx.store.ensureArtifactSubdir('elevenlabs');
      const filename = `${isSfx ? 'sfx' : 'tts'}-${sanitizeName(req.prompt)}-${Date.now().toString(36)}.mp3`;
      const mp3Path = path.join(outDir, filename);
      fs.writeFileSync(mp3Path, audioBuffer);

      const artifact: Artifact = {
        id: crypto.randomUUID(),
        type: 'audio',
        title: label,
        provider: 'elevenlabs',
        missionId: req.missionId,
        stepId: req.stepId,
        filePath: mp3Path,
        assetUrl: ctx.store.toAssetUrl(mp3Path),
        mimeType: 'audio/mpeg',
        createdAt: nowIso(),
        metadata: {
          mode: isSfx ? 'sfx' : 'tts',
          bytes: audioBuffer.length,
          text: req.prompt,
        },
      };

      ctx.store.addArtifact(artifact);
      emit(makeEvent(req, runId, { kind: 'artifact', artifact }));
      emit(makeEvent(req, runId, { kind: 'progress', progress: 100, message: 'Audio listo' }));
      emit(makeEvent(req, runId, { kind: 'done', message: `Audio guardado en ${mp3Path}` }));

      const output = `Audio generado con ElevenLabs (${isSfx ? 'SFX' : 'Text-to-Speech'}).\nArchivo local: ${mp3Path}\nTamaño: ${(audioBuffer.length / 1024).toFixed(1)} KB`;
      return {
        runId,
        provider: 'elevenlabs',
        model: req.params?.model || config.model || 'eleven_multilingual_v2',
        output,
        artifacts: [artifact],
      };
    } finally {
      ctx.unregisterCancel(runId);
    }
  },
};
