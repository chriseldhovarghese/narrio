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

export function measureAudioDurationSec(audio: Uint8Array, contentType = ""): number | null {
  const normalizedType = contentType.toLowerCase();
  if (normalizedType.includes("mpeg") || normalizedType.includes("mp3") || looksLikeMp3(audio)) {
    return measureMp3DurationSec(audio);
  }
  if (normalizedType.includes("wav") || readAscii(audio, 0, 4) === "RIFF") {
    return measureWavDurationSec(audio);
  }
  return null;
}

export function buildEstimatedSentenceTimings(ssml: string, durationSec: number): SentenceTiming[] | undefined {
  const duration = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0;
  if (duration <= 0) return undefined;

  const text = textContentFromSsml(ssml);
  const sentences = text.match(/[^.!?]+[.!?]+(?:["')\]]+)?|[^.!?]+$/gu)
    ?.map((sentence) => sentence.trim())
    .filter(Boolean)
    .slice(0, 120) ?? [];
  if (sentences.length === 0) return undefined;

  const weights = sentences.map((sentence) => Math.max(1, sentence.split(/\s+/u).filter(Boolean).length));
  const totalWeight = weights.reduce((total, weight) => total + weight, 0);
  let cursor = 0;
  return sentences.map((sentence, index) => {
    const wordCount = weights[index] ?? 1;
    const share = wordCount / totalWeight;
    const startSec = roundDuration(cursor);
    const endSec = index === sentences.length - 1
      ? roundDuration(duration)
      : roundDuration(Math.min(duration, cursor + duration * share));
    cursor = endSec;
    return {
      text: sentence,
      startSec,
      endSec: Math.max(endSec, startSec + 0.001),
      wordCount
    };
  });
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

function looksLikeMp3(audio: Uint8Array): boolean {
  return readAscii(audio, 0, 3) === "ID3" || isMp3FrameHeader(audio, 0);
}

function measureMp3DurationSec(audio: Uint8Array): number | null {
  let offset = skipId3v2(audio);
  let duration = 0;
  let frames = 0;

  while (offset + 4 <= audio.length) {
    if (!isMp3FrameHeader(audio, offset)) {
      offset += 1;
      continue;
    }

    const parsed = parseMp3Frame(audio, offset);
    if (!parsed) {
      offset += 1;
      continue;
    }

    duration += parsed.samplesPerFrame / parsed.sampleRate;
    frames += 1;
    offset += parsed.frameLength;
  }

  return frames > 0 ? roundDuration(duration) : null;
}

function measureWavDurationSec(audio: Uint8Array): number | null {
  if (readAscii(audio, 0, 4) !== "RIFF" || readAscii(audio, 8, 4) !== "WAVE") return null;
  let offset = 12;
  let byteRate = 0;
  let dataSize = 0;

  while (offset + 8 <= audio.length) {
    const chunkId = readAscii(audio, offset, 4);
    const chunkSize = readUint32Le(audio, offset + 4);
    if (chunkId === "fmt " && offset + 16 <= audio.length) {
      byteRate = readUint32Le(audio, offset + 12);
    }
    if (chunkId === "data") {
      dataSize = chunkSize;
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  if (byteRate <= 0 || dataSize <= 0) return null;
  return roundDuration(dataSize / byteRate);
}

function skipId3v2(audio: Uint8Array): number {
  if (readAscii(audio, 0, 3) !== "ID3" || audio.length < 10) return 0;
  const size =
    ((audio[6] ?? 0) & 0x7f) << 21
    | ((audio[7] ?? 0) & 0x7f) << 14
    | ((audio[8] ?? 0) & 0x7f) << 7
    | ((audio[9] ?? 0) & 0x7f);
  return Math.min(audio.length, 10 + size);
}

function isMp3FrameHeader(audio: Uint8Array, offset: number): boolean {
  return (
    offset + 1 < audio.length &&
    audio[offset] === 0xff &&
    ((audio[offset + 1] ?? 0) & 0xe0) === 0xe0
  );
}

function parseMp3Frame(audio: Uint8Array, offset: number): {
  frameLength: number;
  sampleRate: number;
  samplesPerFrame: number;
} | null {
  if (offset + 4 > audio.length) return null;
  const b1 = audio[offset + 1] ?? 0;
  const b2 = audio[offset + 2] ?? 0;
  const b3 = audio[offset + 3] ?? 0;
  const versionBits = (b1 >> 3) & 0x03;
  const layerBits = (b1 >> 1) & 0x03;
  const bitrateIndex = (b2 >> 4) & 0x0f;
  const sampleRateIndex = (b2 >> 2) & 0x03;
  const padding = (b2 >> 1) & 0x01;

  if (versionBits === 1 || layerBits !== 1 || bitrateIndex === 0 || bitrateIndex === 15 || sampleRateIndex === 3) {
    return null;
  }

  const version: "mpeg1" | "mpeg2" | "mpeg25" =
    versionBits === 3 ? "mpeg1" : versionBits === 2 ? "mpeg2" : "mpeg25";
  const bitratesKbps = version === "mpeg1"
    ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
    : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
  const baseSampleRates = [44100, 48000, 32000];
  const sampleRate = Math.floor((baseSampleRates[sampleRateIndex] ?? 44100) / (version === "mpeg1" ? 1 : version === "mpeg2" ? 2 : 4));
  const bitrate = (bitratesKbps[bitrateIndex] ?? 0) * 1000;
  if (bitrate <= 0 || sampleRate <= 0) return null;

  const samplesPerFrame = version === "mpeg1" ? 1152 : 576;
  const frameLength = Math.floor((version === "mpeg1" ? 144 : 72) * bitrate / sampleRate + padding);
  if (frameLength <= 4 || offset + frameLength > audio.length + 1) return null;

  return { frameLength, sampleRate, samplesPerFrame };
}

function readAscii(bytes: Uint8Array, start: number, length: number): string {
  if (start + length > bytes.length) return "";
  return String.fromCharCode(...bytes.subarray(start, start + length));
}

function readUint32Le(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] ?? 0)
    | ((bytes[offset + 1] ?? 0) << 8)
    | ((bytes[offset + 2] ?? 0) << 16)
    | ((bytes[offset + 3] ?? 0) << 24)
  ) >>> 0;
}
