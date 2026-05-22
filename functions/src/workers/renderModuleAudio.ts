import { createHash, randomUUID } from "node:crypto";
import { getStorage } from "firebase-admin/storage";
import type { TtsRequest, TtsResponse, WordTiming, SentenceTiming, VoiceParams } from "@narrio/shared";

export interface RenderModuleAudioClient {
  synthesize(request: TtsRequest): Promise<RenderModuleAudioSynthesis>;
}

export interface RenderModuleAudioSynthesis {
  audio: Buffer;
  durationSec: number;
  wordTimings?: WordTiming[];
  sentenceTimings?: SentenceTiming[];
  contentType?: string;
}

export interface RenderModuleAudioOptions {
  client: RenderModuleAudioClient;
  bucket?: AudioStorageBucket;
  now?: () => Date;
  signedUrlTtlMs?: number;
}

export interface AudioStorageBucket {
  name?: string;
  file(path: string): AudioStorageFile;
}

export interface AudioStorageFile {
  save(
    body: Buffer,
    options: {
      contentType: string;
      resumable: false;
      metadata: {
        cacheControl: string;
        metadata: Record<string, string>;
      };
    }
  ): Promise<unknown>;
  getSignedUrl(config: { action: "read"; expires: number | string | Date }): Promise<[string]>;
}

const DEFAULT_SIGNED_URL_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_AUDIO_CONTENT_TYPE = "audio/mpeg";

export async function renderModuleAudio(
  request: TtsRequest,
  options: RenderModuleAudioOptions
): Promise<TtsResponse> {
  validateRequest(request);

  const synthesis = await options.client.synthesize(request);
  if (synthesis.audio.byteLength === 0) {
    throw new Error("TTS provider returned empty audio.");
  }
  if (!Number.isFinite(synthesis.durationSec) || synthesis.durationSec < 0) {
    throw new Error("TTS provider returned an invalid durationSec.");
  }

  const audioStoragePath = buildModuleAudioStoragePath(request.storyId, request.moduleId);
  const bucket = options.bucket ?? getStorage().bucket();
  const file = bucket.file(audioStoragePath);
  const hash = createRenderInputHash(request);
  const downloadToken = randomUUID();

  await file.save(synthesis.audio, {
    contentType: synthesis.contentType ?? DEFAULT_AUDIO_CONTENT_TYPE,
    resumable: false,
    metadata: {
      cacheControl: "public, max-age=31536000, immutable",
      metadata: {
        storyId: request.storyId,
        moduleId: request.moduleId,
        hash,
        firebaseStorageDownloadTokens: downloadToken
      }
    }
  });

  const now = options.now?.() ?? new Date();
  const expires = now.getTime() + (options.signedUrlTtlMs ?? DEFAULT_SIGNED_URL_TTL_MS);
  const [audioUrl] = await file
    .getSignedUrl({ action: "read", expires })
    .catch(() => [buildFirebaseStorageDownloadUrl(bucket, audioStoragePath, downloadToken)] as [string]);

  return {
    audioUrl,
    audioStoragePath,
    durationSec: roundDuration(synthesis.durationSec),
    hash,
    ...(synthesis.wordTimings ? { wordTimings: synthesis.wordTimings } : {}),
    ...(synthesis.sentenceTimings ? { sentenceTimings: synthesis.sentenceTimings } : {})
  };
}

function buildFirebaseStorageDownloadUrl(
  bucket: AudioStorageBucket,
  path: string,
  token: string
): string {
  if (!bucket.name) return `gs://unknown/${path}`;
  return `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucket.name)}/o/${encodeURIComponent(path)}?alt=media&token=${encodeURIComponent(token)}`;
}

export function buildModuleAudioStoragePath(storyId: string, moduleId: string): string {
  validateStorageId("storyId", storyId);
  validateStorageId("moduleId", moduleId);
  return `audio/${storyId}/${moduleId}.mp3`;
}

export function createRenderInputHash(request: TtsRequest): string {
  const payload = {
    ssml: normalizeSsml(request.ssml),
    voice: normalizeVoice(request.voice)
  };
  return createHash("sha256").update(stableStringify(payload)).digest("hex");
}

function validateRequest(request: TtsRequest): void {
  if (!request.ssml.trim()) {
    throw new Error("TTS request ssml is required.");
  }
  validateStorageId("storyId", request.storyId);
  validateStorageId("moduleId", request.moduleId);
  if (!request.voice.voiceId.trim()) {
    throw new Error("TTS request voice.voiceId is required.");
  }
  if (!Number.isFinite(request.voice.paceMultiplier) || request.voice.paceMultiplier <= 0) {
    throw new Error("TTS request voice.paceMultiplier must be greater than 0.");
  }
}

function validateStorageId(name: string, value: string): void {
  if (!value.trim()) {
    throw new Error(`${name} is required.`);
  }
  if (/[\\/]/u.test(value)) {
    throw new Error(`${name} must not contain path separators.`);
  }
}

function normalizeVoice(voice: VoiceParams): { readonly [key: string]: StableJsonValue | undefined } {
  return {
    voiceId: voice.voiceId.trim(),
    paceMultiplier: Number(voice.paceMultiplier.toFixed(3)),
    ...(voice.style ? { style: voice.style } : {}),
    ...(voice.pitchShiftSemitones !== undefined
      ? { pitchShiftSemitones: Number(voice.pitchShiftSemitones.toFixed(3)) }
      : {})
  };
}

function normalizeSsml(ssml: string): string {
  return ssml.replace(/>\s+</gu, "><").replace(/\s+/gu, " ").trim();
}

type StableJsonValue =
  | string
  | number
  | boolean
  | null
  | StableJsonValue[]
  | { readonly [key: string]: StableJsonValue | undefined };

function stableStringify(value: StableJsonValue): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(",")}]`;

  const entries = Object.entries(value)
    .filter((entry): entry is [string, StableJsonValue] => entry[1] !== undefined)
    .sort(([left], [right]) => left.localeCompare(right));

  return `{${entries
    .map(([key, entryValue]) => `${JSON.stringify(key)}:${stableStringify(entryValue)}`)
    .join(",")}}`;
}

function roundDuration(value: number): number {
  return Math.max(0, Math.round(value * 1000) / 1000);
}
