import { GoogleGenAI } from "@google/genai";
import type { TtsRequest, VoiceParams, WordTiming, SentenceTiming } from "@narrio/shared";
import {
  estimateSpeechDurationSec,
  textContentFromSsml,
  validateTtsRequest,
  type TtsClient,
  type TtsSynthesisResult
} from "./ttsClient.js";

export interface GeminiTtsClientOptions {
  client?: GeminiContentClient;
  model?: string;
  defaultVoiceName?: string;
  voiceNameMap?: Readonly<Record<string, string>>;
  apiKey?: string;
  projectId?: string;
  location?: string;
  useVertexAi?: boolean;
}

export interface GeminiContentClient {
  models: {
    generateContent(request: GeminiGenerateContentRequest): Promise<unknown>;
  };
}

export interface GeminiGenerateContentRequest {
  model: string;
  contents: Array<{
    role?: "user";
    parts: Array<{ text: string }>;
  }>;
  config: {
    responseModalities: ["AUDIO"];
    speechConfig: {
      voiceConfig: {
        prebuiltVoiceConfig: {
          voiceName: string;
        };
      };
    };
  };
}

const DEFAULT_GEMINI_TTS_MODEL = "gemini-2.5-flash-preview-tts";
const DEFAULT_GEMINI_VOICE = "Kore";
const DEFAULT_PCM_SAMPLE_RATE = 24_000;
const DEFAULT_PCM_CHANNELS = 1;
const DEFAULT_PCM_BITS_PER_SAMPLE = 16;

export function createGeminiTtsClient(options: GeminiTtsClientOptions = {}): GeminiTtsClient {
  return new GeminiTtsClient(options);
}

export class GeminiTtsClient implements TtsClient {
  private readonly client: GeminiContentClient;
  private readonly model: string;
  private readonly defaultVoiceName: string;
  private readonly voiceNameMap: Readonly<Record<string, string>>;

  constructor(options: GeminiTtsClientOptions = {}) {
    this.client = options.client ?? createDefaultGeminiClient(options);
    this.model = options.model ?? process.env.GEMINI_TTS_MODEL ?? DEFAULT_GEMINI_TTS_MODEL;
    this.defaultVoiceName = options.defaultVoiceName ?? process.env.GEMINI_TTS_VOICE ?? DEFAULT_GEMINI_VOICE;
    this.voiceNameMap = options.voiceNameMap ?? {};
  }

  async synthesize(request: TtsRequest): Promise<TtsSynthesisResult> {
    validateTtsRequest(request);

    const result = await this.client.models.generateContent({
      model: this.model,
      contents: [
        {
          role: "user",
          parts: [{ text: buildGeminiTtsPrompt(request.ssml, request.voice) }]
        }
      ],
      config: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: this.resolveVoiceName(request.voice.voiceId)
            }
          }
        }
      }
    });

    const inlineAudio = findInlineAudio(result);
    if (!inlineAudio) {
      throw new Error("Gemini TTS returned no inline audio data.");
    }

    const wordTimings = findWordTimings(result);
    const sentenceTimings = findSentenceTimings(result);

    const normalizedAudio = normalizeGeminiAudio(
      Buffer.from(inlineAudio.data, "base64"),
      inlineAudio.mimeType
    );

    return {
      audio: normalizedAudio.audio,
      durationSec: estimateSpeechDurationSec(request.ssml, request.voice.paceMultiplier),
      ...(wordTimings ? { wordTimings } : {}),
      ...(sentenceTimings ? { sentenceTimings } : {}),
      contentType: normalizedAudio.contentType
    };
  }

  private resolveVoiceName(voiceId: string): string {
    const mapped = this.voiceNameMap[voiceId];
    return mapped ?? (voiceId === "default" ? this.defaultVoiceName : voiceId);
  }
}

export function buildGeminiTtsPrompt(ssml: string, voice: VoiceParams): string {
  const text = textContentFromSsml(ssml);
  const style = voice.style ?? "neutral";
  const pitch =
    voice.pitchShiftSemitones === undefined ? "natural pitch" : `${voice.pitchShiftSemitones} semitone pitch shift`;

  return [
    "Read this audiobook narration exactly. Do not say markup, tags, or instructions.",
    `Delivery style: ${style}. Pace multiplier: ${voice.paceMultiplier}. Pitch: ${pitch}.`,
    "",
    text
  ].join("\n");
}

export function normalizeGeminiAudio(
  audio: Buffer,
  mimeType = "audio/L16;codec=pcm;rate=24000"
): { audio: Buffer; contentType: string } {
  if (!isRawPcmMimeType(mimeType) || hasKnownContainerHeader(audio)) {
    return {
      audio,
      contentType: mimeType
    };
  }

  const format = parseAudioMimeType(mimeType);
  return {
    audio: wrapPcm16ToWav(audio, format),
    contentType: "audio/wav"
  };
}

export function parseAudioMimeType(mimeType: string): {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
} {
  const rate = readMimeNumber(mimeType, "rate") ?? readMimeNumber(mimeType, "sample-rate");
  const channels = readMimeNumber(mimeType, "channels");
  return {
    sampleRate: rate ?? DEFAULT_PCM_SAMPLE_RATE,
    channels: channels ?? DEFAULT_PCM_CHANNELS,
    bitsPerSample: mimeType.toLowerCase().includes("l8") ? 8 : DEFAULT_PCM_BITS_PER_SAMPLE
  };
}

export function wrapPcm16ToWav(
  pcm: Buffer,
  format: { sampleRate: number; channels: number; bitsPerSample: number }
): Buffer {
  const header = Buffer.alloc(44);
  const byteRate = format.sampleRate * format.channels * (format.bitsPerSample / 8);
  const blockAlign = format.channels * (format.bitsPerSample / 8);

  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + pcm.byteLength, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(format.channels, 22);
  header.writeUInt32LE(format.sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(format.bitsPerSample, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(pcm.byteLength, 40);

  return Buffer.concat([header, pcm]);
}

function isRawPcmMimeType(mimeType: string): boolean {
  const normalized = mimeType.toLowerCase();
  return (
    normalized.includes("audio/l16")
    || normalized.includes("audio/pcm")
    || normalized.includes("linear16")
  );
}

function hasKnownContainerHeader(audio: Buffer): boolean {
  if (audio.length < 4) return false;
  const first4 = audio.subarray(0, 4).toString("ascii");
  if (first4 === "RIFF" || first4 === "OggS" || first4 === "fLaC") return true;
  if (audio.subarray(0, 3).toString("ascii") === "ID3") return true;
  return audio[0] === 0xff && audio.length > 1 && ((audio[1] ?? 0) & 0xe0) === 0xe0;
}

function readMimeNumber(mimeType: string, key: string): number | undefined {
  const pattern = new RegExp(`${key}\\s*=\\s*([0-9]+)`, "iu");
  const match = mimeType.match(pattern);
  if (!match?.[1]) return undefined;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function createDefaultGeminiClient(options: GeminiTtsClientOptions): GeminiContentClient {
  const project =
    options.projectId
    ?? process.env.VERTEX_AI_PROJECT_ID
    ?? process.env.GOOGLE_CLOUD_PROJECT
    ?? process.env.GCLOUD_PROJECT
    ?? process.env.GCP_PROJECT;
  const location = options.location ?? process.env.VERTEX_AI_LOCATION ?? "us-central1";
  const useVertexAi = options.useVertexAi ?? Boolean(project);

  if (useVertexAi) {
    if (!project) {
      throw new Error("A GCP project is required to use Gemini TTS through Vertex AI.");
    }
    return new GoogleGenAI({ vertexai: true, project, location }) as GeminiContentClient;
  }

  const apiKey = options.apiKey ?? process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY, GOOGLE_API_KEY, or a Vertex AI project is required for Gemini TTS.");
  }

  return new GoogleGenAI({ apiKey }) as GeminiContentClient;
}

interface InlineAudio {
  data: string;
  mimeType?: string;
}

function findInlineAudio(value: unknown): InlineAudio | null {
  const inlineData = findObjectWithStringField(value, "data", "inlineData");
  if (!inlineData) return null;

  const data = inlineData["data"];
  const mimeType = inlineData["mimeType"];
  if (typeof data !== "string" || !data.trim()) return null;
  return {
    data,
    ...(typeof mimeType === "string" ? { mimeType } : {})
  };
}

function findWordTimings(value: unknown): WordTiming[] | undefined {
  const raw = findArrayField(value, "wordTimings");
  if (!raw) return undefined;

  const timings = raw.flatMap((entry) => {
    if (!isRecord(entry)) return [];
    const word = entry["word"];
    const startSec = readNumber(entry["startSec"] ?? entry["startTimeSec"]);
    const endSec = readNumber(entry["endSec"] ?? entry["endTimeSec"]);
    if (typeof word !== "string" || startSec === undefined || endSec === undefined) return [];
    return [{ word, startSec, endSec }];
  });

  return timings.length > 0 ? timings : undefined;
}

function findSentenceTimings(value: unknown): SentenceTiming[] | undefined {
  const raw = findArrayField(value, "sentenceTimings");
  if (!raw) return undefined;

  const timings = raw.flatMap((entry) => {
    if (!isRecord(entry)) return [];
    const text = entry["text"];
    const startSec = readNumber(entry["startSec"] ?? entry["startTimeSec"]);
    const endSec = readNumber(entry["endSec"] ?? entry["endTimeSec"]);
    const wordCount = readNumber(entry["wordCount"]);
    if (
      typeof text !== "string"
      || startSec === undefined
      || endSec === undefined
      || wordCount === undefined
    ) {
      return [];
    }
    return [{ text, startSec, endSec, wordCount }];
  });

  return timings.length > 0 ? timings : undefined;
}

function findObjectWithStringField(
  value: unknown,
  fieldName: string,
  preferredParentName?: string
): Record<string, unknown> | null {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findObjectWithStringField(item, fieldName, preferredParentName);
      if (found) return found;
    }
    return null;
  }

  if (!isRecord(value)) return null;

  if (
    preferredParentName
    && isRecord(value[preferredParentName])
    && typeof value[preferredParentName][fieldName] === "string"
  ) {
    return value[preferredParentName];
  }

  if (typeof value[fieldName] === "string") return value;

  for (const child of Object.values(value)) {
    const found = findObjectWithStringField(child, fieldName, preferredParentName);
    if (found) return found;
  }

  return null;
}

function findArrayField(value: unknown, fieldName: string): unknown[] | undefined {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findArrayField(item, fieldName);
      if (found) return found;
    }
    return undefined;
  }

  if (!isRecord(value)) return undefined;
  const direct = value[fieldName];
  if (Array.isArray(direct)) return direct;

  for (const child of Object.values(value)) {
    const found = findArrayField(child, fieldName);
    if (found) return found;
  }

  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}
