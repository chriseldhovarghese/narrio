import { createHash, randomUUID } from "node:crypto";
import { getStorage } from "firebase-admin/storage";
import type {
  TtsRequest,
  TtsResponse,
  TtsResponseSegment,
  WordTiming,
  SentenceTiming,
  VoiceParams
} from "@narrio/shared";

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

export interface RenderModuleAudioSfxClient {
  synthesize(request: { prompt: string; durationSec?: number }): Promise<{
    audio: Buffer;
    durationSec: number;
    contentType?: string;
  }>;
}

export type RenderModuleSegmentInput =
  | { kind: "narration"; ssml: string }
  | { kind: "sfx"; prompt: string; durationSec?: number };

export interface RenderModuleAudioWithSegmentsOptions {
  client: RenderModuleAudioClient;
  sfxClient: RenderModuleAudioSfxClient;
  bucket?: AudioStorageBucket;
  now?: () => Date;
  signedUrlTtlMs?: number;
}

export interface RenderModuleAudioWithSegmentsRequest {
  storyId: string;
  moduleId: string;
  voice: VoiceParams;
  segments: RenderModuleSegmentInput[];
  /** Original full SSML used for the input hash and to retain compatibility. */
  ssml: string;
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

  const audioUrl = await resolveAudioUrl(file, bucket, audioStoragePath, downloadToken, options);

  return {
    audioUrl,
    audioStoragePath,
    durationSec: roundDuration(synthesis.durationSec),
    hash,
    ...(synthesis.wordTimings ? { wordTimings: synthesis.wordTimings } : {}),
    ...(synthesis.sentenceTimings ? { sentenceTimings: synthesis.sentenceTimings } : {})
  };
}

export async function renderModuleAudioWithSegments(
  request: RenderModuleAudioWithSegmentsRequest,
  options: RenderModuleAudioWithSegmentsOptions
): Promise<TtsResponse> {
  if (!request.segments.length) {
    throw new Error("renderModuleAudioWithSegments requires at least one segment.");
  }
  validateStorageId("storyId", request.storyId);
  validateStorageId("moduleId", request.moduleId);
  if (!request.voice.voiceId.trim()) {
    throw new Error("voice.voiceId is required.");
  }

  const bucket = options.bucket ?? getStorage().bucket();
  const audioStoragePath = buildModuleAudioStoragePath(request.storyId, request.moduleId);
  const hash = createRenderInputHash({
    ssml: request.ssml,
    voice: request.voice,
    storyId: request.storyId,
    moduleId: request.moduleId
  });
  const downloadToken = randomUUID();

  const rendered: Array<{
    kind: "narration" | "sfx";
    audio: Buffer;
    durationSec: number;
    storagePath: string;
    audioUrl: string;
    prompt?: string;
    contentType: string;
  }> = [];

  for (const [index, segment] of request.segments.entries()) {
    const segmentStoragePath = buildSegmentStoragePath(request.storyId, request.moduleId, index);
    const segmentFile = bucket.file(segmentStoragePath);
    const segmentToken = randomUUID();

    if (segment.kind === "narration") {
      const synthesis = await options.client.synthesize({
        ssml: segment.ssml,
        voice: request.voice,
        storyId: request.storyId,
        moduleId: request.moduleId
      });
      if (synthesis.audio.byteLength === 0) {
        throw new Error("TTS provider returned empty audio for narration segment.");
      }
      const contentType = synthesis.contentType ?? DEFAULT_AUDIO_CONTENT_TYPE;
      await segmentFile.save(synthesis.audio, {
        contentType,
        resumable: false,
        metadata: {
          cacheControl: "public, max-age=31536000, immutable",
          metadata: {
            storyId: request.storyId,
            moduleId: request.moduleId,
            segmentIndex: String(index),
            segmentKind: "narration",
            firebaseStorageDownloadTokens: segmentToken
          }
        }
      });
      const audioUrl = await resolveAudioUrl(
        segmentFile,
        bucket,
        segmentStoragePath,
        segmentToken,
        options
      );
      rendered.push({
        kind: "narration",
        audio: synthesis.audio,
        durationSec: synthesis.durationSec,
        storagePath: segmentStoragePath,
        audioUrl,
        contentType
      });
      continue;
    }

    const sfx = await options.sfxClient.synthesize({
      prompt: segment.prompt,
      ...(segment.durationSec !== undefined ? { durationSec: segment.durationSec } : {})
    });
    if (sfx.audio.byteLength === 0) {
      throw new Error("Sound effect provider returned empty audio.");
    }
    const contentType = sfx.contentType ?? DEFAULT_AUDIO_CONTENT_TYPE;
    await segmentFile.save(sfx.audio, {
      contentType,
      resumable: false,
      metadata: {
        cacheControl: "public, max-age=31536000, immutable",
        metadata: {
          storyId: request.storyId,
          moduleId: request.moduleId,
          segmentIndex: String(index),
          segmentKind: "sfx",
          sfxPrompt: segment.prompt.slice(0, 120),
          firebaseStorageDownloadTokens: segmentToken
        }
      }
    });
    const audioUrl = await resolveAudioUrl(
      segmentFile,
      bucket,
      segmentStoragePath,
      segmentToken,
      options
    );
    rendered.push({
      kind: "sfx",
      audio: sfx.audio,
      durationSec: sfx.durationSec,
      storagePath: segmentStoragePath,
      audioUrl,
      prompt: segment.prompt,
      contentType
    });
  }

  const combined = concatMp3Segments(rendered.map((segment) => segment.audio));
  const combinedContentType =
    rendered.find((segment) => segment.kind === "narration")?.contentType
    ?? rendered[0]?.contentType
    ?? DEFAULT_AUDIO_CONTENT_TYPE;
  const combinedFile = bucket.file(audioStoragePath);
  await combinedFile.save(combined, {
    contentType: combinedContentType,
    resumable: false,
    metadata: {
      cacheControl: "public, max-age=31536000, immutable",
      metadata: {
        storyId: request.storyId,
        moduleId: request.moduleId,
        hash,
        segmentCount: String(rendered.length),
        firebaseStorageDownloadTokens: downloadToken
      }
    }
  });
  const combinedAudioUrl = await resolveAudioUrl(
    combinedFile,
    bucket,
    audioStoragePath,
    downloadToken,
    options
  );

  const totalDurationSec = rendered.reduce((total, segment) => total + segment.durationSec, 0);
  const segments: TtsResponseSegment[] = rendered.map((segment) => ({
    kind: segment.kind,
    audioUrl: segment.audioUrl,
    audioStoragePath: segment.storagePath,
    durationSec: roundDuration(segment.durationSec),
    ...(segment.prompt ? { prompt: segment.prompt } : {})
  }));

  return {
    audioUrl: combinedAudioUrl,
    audioStoragePath,
    durationSec: roundDuration(totalDurationSec),
    hash,
    segments
  };
}

async function resolveAudioUrl(
  file: AudioStorageFile,
  bucket: AudioStorageBucket,
  path: string,
  downloadToken: string,
  options: { now?: () => Date; signedUrlTtlMs?: number }
): Promise<string> {
  const now = options.now?.() ?? new Date();
  const expires = now.getTime() + (options.signedUrlTtlMs ?? DEFAULT_SIGNED_URL_TTL_MS);
  const [audioUrl] = await file
    .getSignedUrl({ action: "read", expires })
    .catch(() => [buildFirebaseStorageDownloadUrl(bucket, path, downloadToken)] as [string]);
  return audioUrl;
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

export function buildSegmentStoragePath(
  storyId: string,
  moduleId: string,
  index: number
): string {
  validateStorageId("storyId", storyId);
  validateStorageId("moduleId", moduleId);
  if (!Number.isInteger(index) || index < 0 || index > 999) {
    throw new Error(`segment index must be an integer in [0, 999], received ${index}.`);
  }
  return `audio/${storyId}/${moduleId}/segment-${String(index).padStart(3, "0")}.mp3`;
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

export function concatMp3Segments(segments: readonly Buffer[]): Buffer {
  if (segments.length === 0) return Buffer.alloc(0);
  const parts: Buffer[] = [];
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index];
    if (!segment || segment.length === 0) continue;
    parts.push(index === 0 ? segment : stripLeadingNonAudio(segment));
  }
  return Buffer.concat(parts);
}

/**
 * Strip an ID3v2 header (if present) and skip ahead to the first MPEG audio
 * frame sync byte pair (0xFF 0xFx). Used when concatenating multiple MP3
 * clips into a single stream: only the first clip keeps its ID3 header so
 * the resulting file decodes as one continuous MPEG audio stream instead
 * of confusing browsers with metadata blocks mid-stream.
 */
export function stripLeadingNonAudio(buffer: Buffer): Buffer {
  if (buffer.length < 4) return buffer;

  let offset = 0;
  if (buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33 && buffer.length >= 10) {
    const size =
      ((buffer[6]! & 0x7f) << 21) |
      ((buffer[7]! & 0x7f) << 14) |
      ((buffer[8]! & 0x7f) << 7) |
      (buffer[9]! & 0x7f);
    offset = 10 + size;
    if (offset >= buffer.length) return Buffer.alloc(0);
  }

  while (offset < buffer.length - 1) {
    if (buffer[offset] === 0xff && (buffer[offset + 1]! & 0xe0) === 0xe0) {
      return buffer.subarray(offset);
    }
    offset += 1;
  }

  return Buffer.alloc(0);
}
