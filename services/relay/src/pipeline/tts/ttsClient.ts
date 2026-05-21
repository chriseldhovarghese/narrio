import { createHash } from "node:crypto";
import type { TtsRequest, VoiceParams, WordTiming, SentenceTiming } from "@narrio/shared";

export interface TtsSynthesisResult {
  audio: Buffer;
  durationSec: number;
  wordTimings?: WordTiming[];
  sentenceTimings?: SentenceTiming[];
  contentType?: string;
}

export interface TtsClient {
  synthesize(request: TtsRequest): Promise<TtsSynthesisResult>;
}

export const TTS_AUDIO_CONTENT_TYPE = "audio/mpeg";

export function validateTtsRequest(request: TtsRequest): void {
  if (!request.ssml.trim()) {
    throw new Error("TTS request ssml is required.");
  }
  validateStorageId("storyId", request.storyId);
  validateStorageId("moduleId", request.moduleId);
  validateVoiceParams(request.voice);
}

export function createTtsInputHash(request: TtsRequest): string {
  const payload = {
    ssml: normalizeSsmlForHash(request.ssml),
    voice: normalizeVoiceForHash(request.voice)
  };
  return createHash("sha256").update(stableStringify(payload)).digest("hex");
}

export function estimateSpeechDurationSec(ssml: string, paceMultiplier: number): number {
  const text = textContentFromSsml(ssml);
  const wordCount = text.split(/\s+/u).filter(Boolean).length;
  if (wordCount === 0) return 0;

  const safePace = Number.isFinite(paceMultiplier) && paceMultiplier > 0 ? paceMultiplier : 1;
  const wordsPerMinute = 155 * safePace;
  return roundDuration((wordCount / wordsPerMinute) * 60);
}

export function textContentFromSsml(ssml: string): string {
  return ssml
    .replace(/<break\b[^>]*\/?>/giu, " ")
    .replace(/<[^>]+>/gu, "")
    .replace(/&quot;/gu, '"')
    .replace(/&apos;/gu, "'")
    .replace(/&gt;/gu, ">")
    .replace(/&lt;/gu, "<")
    .replace(/&amp;/gu, "&")
    .replace(/\s+/gu, " ")
    .trim();
}

function validateStorageId(name: string, value: string): void {
  if (!value.trim()) {
    throw new Error(`TTS request ${name} is required.`);
  }
  if (/[\\/]/u.test(value)) {
    throw new Error(`TTS request ${name} must not contain path separators.`);
  }
}

function validateVoiceParams(voice: VoiceParams): void {
  if (!voice.voiceId.trim()) {
    throw new Error("TTS request voice.voiceId is required.");
  }
  if (!Number.isFinite(voice.paceMultiplier) || voice.paceMultiplier <= 0) {
    throw new Error("TTS request voice.paceMultiplier must be greater than 0.");
  }
}

function normalizeSsmlForHash(ssml: string): string {
  return ssml.replace(/>\s+</gu, "><").replace(/\s+/gu, " ").trim();
}

function normalizeVoiceForHash(voice: VoiceParams): { readonly [key: string]: StableJsonValue | undefined } {
  return {
    voiceId: voice.voiceId.trim(),
    paceMultiplier: Number(voice.paceMultiplier.toFixed(3)),
    ...(voice.style ? { style: voice.style } : {}),
    ...(voice.pitchShiftSemitones !== undefined
      ? { pitchShiftSemitones: Number(voice.pitchShiftSemitones.toFixed(3)) }
      : {})
  };
}

type StableJsonValue =
  | string
  | number
  | boolean
  | null
  | StableJsonValue[]
  | { readonly [key: string]: StableJsonValue | undefined };

function stableStringify(value: StableJsonValue): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }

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
