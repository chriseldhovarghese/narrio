export interface ElevenLabsSoundEffectsClientOptions {
  apiKey?: string;
  baseUrl?: string;
  modelId?: string;
  outputFormat?: string;
  defaultDurationSec?: number;
  defaultPromptInfluence?: number;
  fetch?: ElevenLabsSoundEffectsFetch;
}

export interface ElevenLabsSoundEffectsRequest {
  prompt: string;
  durationSec?: number;
  promptInfluence?: number;
}

export interface ElevenLabsSoundEffectsResult {
  audio: Buffer;
  durationSec: number;
  contentType: string;
}

export interface ElevenLabsSoundEffectsClient {
  synthesize(request: ElevenLabsSoundEffectsRequest): Promise<ElevenLabsSoundEffectsResult>;
}

export interface ElevenLabsSoundEffectsFetchResponse {
  ok: boolean;
  status: number;
  statusText: string;
  headers: { get(name: string): string | null };
  arrayBuffer(): Promise<ArrayBuffer>;
  text(): Promise<string>;
}

export type ElevenLabsSoundEffectsFetch = (
  url: string,
  init: { method: "POST"; headers: Record<string, string>; body: string }
) => Promise<ElevenLabsSoundEffectsFetchResponse>;

const DEFAULT_BASE_URL = "https://api.elevenlabs.io";
const DEFAULT_MODEL_ID = "eleven_text_to_sound_v2";
const DEFAULT_OUTPUT_FORMAT = "mp3_44100_128";
const DEFAULT_DURATION_SEC = 2.5;
const DEFAULT_PROMPT_INFLUENCE = 0.5;
const MIN_DURATION_SEC = 0.5;
const MAX_DURATION_SEC = 30;

export function createElevenLabsSoundEffectsClient(
  options: ElevenLabsSoundEffectsClientOptions = {}
): ElevenLabsSoundEffectsClient {
  return new ElevenLabsSoundEffectsClientImpl(options);
}

class ElevenLabsSoundEffectsClientImpl implements ElevenLabsSoundEffectsClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly modelId: string;
  private readonly outputFormat: string;
  private readonly defaultDurationSec: number;
  private readonly defaultPromptInfluence: number;
  private readonly fetch: ElevenLabsSoundEffectsFetch;

  constructor(options: ElevenLabsSoundEffectsClientOptions) {
    this.apiKey = requireSetting(
      options.apiKey ?? process.env.ELEVENLABS_API_KEY,
      "ELEVENLABS_API_KEY is required for ElevenLabs sound effects."
    );
    this.baseUrl = trimTrailingSlash(
      options.baseUrl ?? process.env.ELEVENLABS_API_BASE_URL ?? DEFAULT_BASE_URL
    );
    this.modelId =
      options.modelId ?? process.env.ELEVENLABS_SFX_MODEL_ID ?? DEFAULT_MODEL_ID;
    this.outputFormat =
      options.outputFormat ?? process.env.ELEVENLABS_SFX_OUTPUT_FORMAT ?? DEFAULT_OUTPUT_FORMAT;
    this.defaultDurationSec = clampDuration(
      options.defaultDurationSec
        ?? parseFiniteNumber(process.env.ELEVENLABS_SFX_DEFAULT_DURATION)
        ?? DEFAULT_DURATION_SEC
    );
    this.defaultPromptInfluence = clampUnit(
      options.defaultPromptInfluence
        ?? parseFiniteNumber(process.env.ELEVENLABS_SFX_PROMPT_INFLUENCE)
        ?? DEFAULT_PROMPT_INFLUENCE
    );
    this.fetch = options.fetch ?? createDefaultFetch();
  }

  async synthesize(request: ElevenLabsSoundEffectsRequest): Promise<ElevenLabsSoundEffectsResult> {
    const prompt = request.prompt.trim();
    if (!prompt) {
      throw new Error("ElevenLabs sound effects prompt is required.");
    }

    const durationSec = clampDuration(request.durationSec ?? this.defaultDurationSec);
    const promptInfluence = clampUnit(request.promptInfluence ?? this.defaultPromptInfluence);
    const url = `${this.baseUrl}/v1/sound-generation?output_format=${encodeURIComponent(this.outputFormat)}`;
    const response = await this.fetch(url, {
      method: "POST",
      headers: {
        "xi-api-key": this.apiKey,
        "Content-Type": "application/json",
        Accept: "audio/mpeg"
      },
      body: JSON.stringify({
        text: prompt,
        model_id: this.modelId,
        duration_seconds: durationSec,
        prompt_influence: promptInfluence
      })
    });

    if (!response.ok) {
      throw new Error(
        `ElevenLabs sound-generation request failed (${response.status} ${response.statusText}): ${await safeReadError(response)}`
      );
    }

    return {
      audio: Buffer.from(await response.arrayBuffer()),
      durationSec,
      contentType: response.headers.get("content-type") ?? "audio/mpeg"
    };
  }
}

function clampDuration(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_DURATION_SEC;
  return Math.min(MAX_DURATION_SEC, Math.max(MIN_DURATION_SEC, value));
}

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_PROMPT_INFLUENCE;
  return Math.min(1, Math.max(0, value));
}

function parseFiniteNumber(value: string | undefined): number | undefined {
  if (!value?.trim()) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function requireSetting(value: string | undefined, message: string): string {
  const normalized = value?.trim();
  if (!normalized) throw new Error(message);
  return normalized;
}

function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/u, "");
}

function createDefaultFetch(): ElevenLabsSoundEffectsFetch {
  if (typeof globalThis.fetch !== "function") {
    throw new Error("global fetch is required for ElevenLabs sound effects.");
  }
  return globalThis.fetch as unknown as ElevenLabsSoundEffectsFetch;
}

async function safeReadError(response: ElevenLabsSoundEffectsFetchResponse): Promise<string> {
  try {
    const text = await response.text();
    return text.replace(/\s+/gu, " ").trim().slice(0, 500) || "empty response body";
  } catch {
    return "unreadable response body";
  }
}
