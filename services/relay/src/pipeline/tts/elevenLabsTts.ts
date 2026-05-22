import type { TtsRequest } from "@narrio/shared";
import {
  buildEstimatedSentenceTimings,
  estimateSpeechDurationSec,
  measureAudioDurationSec,
  validateTtsRequest,
  type TtsClient,
  type TtsSynthesisResult
} from "./ttsClient.js";

export type ElevenLabsTtsMode = "auto" | "speech" | "dialogue";
export type ElevenLabsTextNormalization = "auto" | "on" | "off";

export interface ElevenLabsVoiceSettings {
  stability?: number;
  similarity_boost?: number;
  style?: number;
  use_speaker_boost?: boolean;
  speed?: number;
}

export interface ElevenLabsTtsClientOptions {
  apiKey?: string;
  baseUrl?: string;
  modelId?: string;
  outputFormat?: string;
  defaultVoiceId?: string;
  voiceIdMap?: Readonly<Record<string, string>>;
  voiceSettings?: ElevenLabsVoiceSettings;
  mode?: ElevenLabsTtsMode;
  maxDialogueCharacters?: number;
  fetch?: ElevenLabsFetch;
  seed?: number;
  applyTextNormalization?: ElevenLabsTextNormalization;
}

export interface ElevenLabsTextSegment {
  text: string;
  voiceName: string;
}

export interface ElevenLabsFetchResponse {
  ok: boolean;
  status: number;
  statusText: string;
  headers: {
    get(name: string): string | null;
  };
  arrayBuffer(): Promise<ArrayBuffer>;
  text(): Promise<string>;
}

export type ElevenLabsFetch = (
  url: string,
  init: {
    method: "POST";
    headers: Record<string, string>;
    body: string;
  }
) => Promise<ElevenLabsFetchResponse>;

interface ParseState {
  voiceName: string;
  prosody: {
    rate?: string;
    pitch?: string;
    volume?: string;
  };
}

interface StateFrame {
  tagName: string;
  state: ParseState;
}

interface ParsedSsmlTag {
  name: string;
  attributes: Readonly<Record<string, string>>;
  closing: boolean;
  selfClosing: boolean;
}

interface DialogueInput {
  text: string;
  voice_id: string;
}

const DEFAULT_BASE_URL = "https://api.elevenlabs.io";
const DEFAULT_MODEL_ID = "eleven_v3";
const DEFAULT_OUTPUT_FORMAT = "mp3_44100_128";
const DEFAULT_MAX_DIALOGUE_CHARACTERS = 2_000;
const DEFAULT_VOICE_SETTINGS: Required<Pick<
  ElevenLabsVoiceSettings,
  "stability" | "similarity_boost" | "style" | "use_speaker_boost"
>> = {
  stability: 0.45,
  similarity_boost: 0.8,
  style: 0.35,
  use_speaker_boost: true
};

export function createElevenLabsTtsClient(
  options: ElevenLabsTtsClientOptions = {}
): ElevenLabsTtsClient {
  return new ElevenLabsTtsClient(options);
}

export class ElevenLabsTtsClient implements TtsClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly modelId: string;
  private readonly outputFormat: string;
  private readonly defaultVoiceId: string;
  private readonly voiceIdMap: Readonly<Record<string, string>>;
  private readonly voiceSettings: ElevenLabsVoiceSettings;
  private readonly mode: ElevenLabsTtsMode;
  private readonly maxDialogueCharacters: number;
  private readonly fetch: ElevenLabsFetch;
  private readonly seed: number | undefined;
  private readonly applyTextNormalization: ElevenLabsTextNormalization;

  constructor(options: ElevenLabsTtsClientOptions = {}) {
    this.apiKey = requiredSetting(
      options.apiKey ?? process.env.ELEVENLABS_API_KEY,
      "ELEVENLABS_API_KEY is required for ElevenLabs TTS."
    );
    this.defaultVoiceId = requiredSetting(
      options.defaultVoiceId
        ?? process.env.ELEVENLABS_VOICE_ID_DEFAULT
        ?? process.env.ELEVENLABS_DEFAULT_VOICE_ID
        ?? process.env.ELEVENLABS_VOICE_ID,
      "ELEVENLABS_VOICE_ID_DEFAULT is required for ElevenLabs TTS."
    );
    this.baseUrl = trimTrailingSlash(
      options.baseUrl ?? process.env.ELEVENLABS_API_BASE_URL ?? DEFAULT_BASE_URL
    );
    this.modelId = options.modelId ?? process.env.ELEVENLABS_MODEL_ID ?? DEFAULT_MODEL_ID;
    this.outputFormat =
      options.outputFormat ?? process.env.ELEVENLABS_OUTPUT_FORMAT ?? DEFAULT_OUTPUT_FORMAT;
    this.voiceIdMap = options.voiceIdMap ?? readVoiceIdMapFromEnv();
    this.voiceSettings = options.voiceSettings ?? readVoiceSettingsFromEnv();
    this.mode = options.mode ?? readTtsModeFromEnv();
    this.maxDialogueCharacters =
      options.maxDialogueCharacters
      ?? readPositiveInteger(process.env.ELEVENLABS_MAX_DIALOGUE_CHARACTERS)
      ?? DEFAULT_MAX_DIALOGUE_CHARACTERS;
    this.fetch = options.fetch ?? createDefaultFetch();
    this.seed = options.seed ?? readPositiveInteger(process.env.ELEVENLABS_SEED);
    this.applyTextNormalization =
      options.applyTextNormalization ?? readTextNormalizationFromEnv() ?? "auto";
  }

  async synthesize(request: TtsRequest): Promise<TtsSynthesisResult> {
    validateTtsRequest(request);

    const segments = parseElevenLabsSsmlSegments(request.ssml, request.voice.voiceId);
    if (segments.length === 0) {
      throw new Error("ElevenLabs TTS received no speakable text.");
    }

    const dialogueInputs = segments.map((segment) => ({
      text: segment.text,
      voice_id: this.resolveVoiceId(segment.voiceName)
    }));
    const totalCharacters = totalInputCharacters(dialogueInputs);
    const hasDialogueTurns = hasMultipleDialogueTurns(dialogueInputs);
    const shouldUseDialogue = this.mode === "dialogue" || (this.mode === "auto" && hasDialogueTurns);

    if (shouldUseDialogue) {
      if (totalCharacters > this.maxDialogueCharacters) {
        throw new Error(
          `ElevenLabs Text to Dialogue input is ${totalCharacters} characters; max configured reliable size is ${this.maxDialogueCharacters}. Split this module instead of flattening character voices into one narrator.`
        );
      }
      return this.synthesizeDialogue(request, dialogueInputs);
    }

    return this.synthesizeSpeech(request, segments);
  }

  private async synthesizeSpeech(
    request: TtsRequest,
    segments: readonly ElevenLabsTextSegment[]
  ): Promise<TtsSynthesisResult> {
    const voiceId = this.resolveVoiceId(segments[0]?.voiceName ?? request.voice.voiceId);
    const text = segments.map((segment) => segment.text).join(" ").trim();
    const voiceSettings = this.voiceSettingsForRequest(request);
    const payload: Record<string, unknown> = {
      text,
      model_id: this.modelId,
      voice_settings: voiceSettings,
      apply_text_normalization: this.applyTextNormalization
    };
    if (this.seed !== undefined) {
      payload["seed"] = this.seed;
    }

    const audio = await this.postAudio(
      `/v1/text-to-speech/${encodeURIComponent(voiceId)}`,
      payload
    );
    return this.toSynthesisResult(request, audio);
  }

  private async synthesizeDialogue(
    request: TtsRequest,
    inputs: readonly DialogueInput[]
  ): Promise<TtsSynthesisResult> {
    const uniqueVoiceIds = new Set(inputs.map((input) => input.voice_id));
    if (uniqueVoiceIds.size > 10) {
      throw new Error(
        `ElevenLabs Text to Dialogue supports at most 10 unique voices; received ${uniqueVoiceIds.size}.`
      );
    }

    const payload: Record<string, unknown> = {
      inputs,
      model_id: this.modelId,
      apply_text_normalization: this.applyTextNormalization
    };
    if (this.seed !== undefined) {
      payload["seed"] = this.seed;
    }

    const audio = await this.postAudio("/v1/text-to-dialogue", payload);
    return this.toSynthesisResult(request, audio);
  }

  private async postAudio(
    path: string,
    payload: Record<string, unknown>
  ): Promise<{ audio: Buffer; contentType: string }> {
    const url = `${this.baseUrl}${path}?output_format=${encodeURIComponent(this.outputFormat)}`;
    const response = await this.fetch(url, {
      method: "POST",
      headers: {
        "xi-api-key": this.apiKey,
        "Content-Type": "application/json",
        Accept: "audio/mpeg"
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      throw new Error(
        `ElevenLabs TTS request failed (${response.status} ${response.statusText}): ${await safeReadError(response)}`
      );
    }

    return {
      audio: Buffer.from(await response.arrayBuffer()),
      contentType: response.headers.get("content-type") ?? "audio/mpeg"
    };
  }

  private toSynthesisResult(
    request: TtsRequest,
    audio: { audio: Buffer; contentType: string }
  ): TtsSynthesisResult {
    const estimatedDuration = estimateSpeechDurationSec(request.ssml, request.voice.paceMultiplier);
    const measuredDuration = measureAudioDurationSec(audio.audio, audio.contentType);
    const durationSec = measuredDuration ?? estimatedDuration;
    const sentenceTimings = buildEstimatedSentenceTimings(request.ssml, durationSec);
    return {
      audio: audio.audio,
      durationSec,
      contentType: audio.contentType,
      ...(sentenceTimings ? { sentenceTimings } : {})
    };
  }

  private resolveVoiceId(voiceName: string): string {
    const normalized = voiceName.trim();
    if (!normalized || normalized === "default") {
      return this.defaultVoiceId;
    }

    const mapped =
      this.voiceIdMap[normalized]
      ?? this.voiceIdMap[normalized.toLowerCase()]
      ?? this.voiceIdMap[slugifyVoiceName(normalized)];
    if (mapped) return mapped;

    return looksLikeElevenLabsVoiceId(normalized) ? normalized : this.defaultVoiceId;
  }

  private voiceSettingsForRequest(request: TtsRequest): ElevenLabsVoiceSettings {
    return {
      ...this.voiceSettings,
      speed: clampNumber(request.voice.paceMultiplier, 0.7, 1.2)
    };
  }
}

export function parseElevenLabsSsmlSegments(
  ssml: string,
  defaultVoiceName = "default"
): ElevenLabsTextSegment[] {
  const initialState: ParseState = {
    voiceName: defaultVoiceName.trim() || "default",
    prosody: {}
  };
  const stateFrames: StateFrame[] = [];
  const segments: ElevenLabsTextSegment[] = [];
  let state = cloneState(initialState);
  let cursor = 0;
  const tagPattern = /<[^>]+>/gu;
  let match = tagPattern.exec(ssml);

  const appendText = (raw: string) => {
    const normalized = normalizeSpeakableText(decodeSsmlText(raw));
    if (!normalized) return;
    appendSegment(segments, {
      voiceName: state.voiceName,
      text: applyProsodyCue(normalized, state.prosody)
    });
  };

  const appendBreak = (tag: ParsedSsmlTag) => {
    const duration = tag.attributes.time ?? tag.attributes.duration;
    appendSegment(segments, {
      voiceName: state.voiceName === initialState.voiceName
        ? segments.at(-1)?.voiceName ?? state.voiceName
        : state.voiceName,
      text: pauseTextForBreak(duration)
    });
  };

  while (match) {
    if (match.index > cursor) {
      appendText(ssml.slice(cursor, match.index));
    }

    const tag = parseSsmlTag(match[0]);
    if (tag) {
      if (tag.name === "break" || tag.name === "pause") {
        appendBreak(tag);
      } else if (tag.closing) {
        state = restoreState(tag.name, state, stateFrames);
      } else if (tag.name === "voice") {
        stateFrames.push({ tagName: tag.name, state: cloneState(state) });
        state = {
          ...state,
          voiceName: decodeSsmlText(tag.attributes.name ?? tag.attributes.voice ?? state.voiceName)
        };
      } else if (tag.name === "prosody") {
        stateFrames.push({ tagName: tag.name, state: cloneState(state) });
        state = {
          ...state,
          prosody: {
            ...state.prosody,
            ...readProsodyAttributes(tag.attributes)
          }
        };
      }
    }

    cursor = match.index + match[0].length;
    match = tagPattern.exec(ssml);
  }

  if (cursor < ssml.length) {
    appendText(ssml.slice(cursor));
  }

  return segments.filter((segment) => segment.text.length > 0);
}

function appendSegment(
  segments: ElevenLabsTextSegment[],
  segment: ElevenLabsTextSegment
): void {
  const previous = segments.at(-1);
  if (previous?.voiceName === segment.voiceName) {
    previous.text = normalizeSpeakableText(`${previous.text} ${segment.text}`);
    return;
  }
  segments.push(segment);
}

function parseSsmlTag(raw: string): ParsedSsmlTag | undefined {
  const match = /^<\s*(\/?)\s*([a-z][a-z0-9-]*)\b([^>]*)>$/iu.exec(raw);
  if (!match?.[2]) return undefined;
  const name = match[2].toLowerCase();
  if (!["speak", "p", "voice", "prosody", "break", "pause"].includes(name)) return undefined;
  return {
    name,
    attributes: parseAttributes(match[3] ?? ""),
    closing: match[1] === "/",
    selfClosing: /\/\s*>$/u.test(raw) || name === "break" || name === "pause"
  };
}

function parseAttributes(raw: string): Readonly<Record<string, string>> {
  const attributes: Record<string, string> = {};
  const pattern = /([a-z][a-z-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/giu;
  let match = pattern.exec(raw);

  while (match) {
    const key = match[1]?.toLowerCase();
    const value = match[2] ?? match[3] ?? match[4];
    if (key && value !== undefined) {
      attributes[key] = decodeSsmlText(value);
    }
    match = pattern.exec(raw);
  }

  return attributes;
}

function restoreState(tagName: string, currentState: ParseState, frames: StateFrame[]): ParseState {
  for (let index = frames.length - 1; index >= 0; index -= 1) {
    const frame = frames[index];
    if (frame?.tagName === tagName) {
      frames.splice(index, 1);
      return frame.state;
    }
  }
  return currentState;
}

function readProsodyAttributes(
  attributes: Readonly<Record<string, string>>
): ParseState["prosody"] {
  return {
    ...(attributes.rate ? { rate: attributes.rate.toLowerCase() } : {}),
    ...(attributes.pitch ? { pitch: attributes.pitch.toLowerCase() } : {}),
    ...(attributes.volume ? { volume: attributes.volume.toLowerCase() } : {})
  };
}

function applyProsodyCue(text: string, prosody: ParseState["prosody"]): string {
  if (/^\s*\[[a-z][^\]]*\]/iu.test(text)) {
    return text;
  }

  const cue = prosodyCue(prosody);
  return cue ? `${cue} ${text}` : text;
}

function prosodyCue(prosody: ParseState["prosody"]): string | undefined {
  const ratePercent = readPercent(prosody.rate);
  const pitchValue = prosody.pitch ?? "";
  const volume = prosody.volume ?? "";

  if (
    volume.includes("soft")
    && ((ratePercent !== undefined && ratePercent <= 92) || pitchValue.startsWith("-"))
  ) {
    return "[whispers]";
  }
  if (ratePercent !== undefined && ratePercent >= 106) {
    return "[excited]";
  }
  if (ratePercent !== undefined && ratePercent <= 92) {
    return "[softly]";
  }
  if (pitchValue.startsWith("+")) {
    return "[curious]";
  }
  return undefined;
}

function pauseTextForBreak(duration: string | undefined): string {
  const milliseconds = durationToMilliseconds(duration);
  if (milliseconds >= 1200) return "[long pause]";
  if (milliseconds >= 600) return "[pause]";
  return "[short pause]";
}

function durationToMilliseconds(value: string | undefined): number {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) return 300;
  const match = /^(\d+(?:\.\d+)?)(ms|s)$/u.exec(normalized);
  if (!match?.[1] || !match[2]) return 300;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount)) return 300;
  return match[2] === "s" ? amount * 1000 : amount;
}

function normalizeSpeakableText(value: string): string {
  return value.replace(/\s+/gu, " ").trim();
}

function decodeSsmlText(value: string): string {
  return value
    .replace(/&quot;/gu, '"')
    .replace(/&apos;/gu, "'")
    .replace(/&gt;/gu, ">")
    .replace(/&lt;/gu, "<")
    .replace(/&amp;/gu, "&");
}

function cloneState(state: ParseState): ParseState {
  return {
    voiceName: state.voiceName,
    prosody: { ...state.prosody }
  };
}

function hasMultipleDialogueTurns(inputs: readonly DialogueInput[]): boolean {
  return new Set(inputs.map((input) => input.voice_id)).size > 1;
}

function totalInputCharacters(inputs: readonly DialogueInput[]): number {
  return inputs.reduce((total, input) => total + input.text.length, 0);
}

function readVoiceIdMapFromEnv(): Readonly<Record<string, string>> {
  const raw = process.env.ELEVENLABS_VOICE_MAP_JSON ?? process.env.ELEVENLABS_VOICE_MAP;
  if (!raw?.trim()) return {};

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed)
        .filter((entry): entry is [string, string] => typeof entry[1] === "string" && entry[1].trim().length > 0)
        .flatMap(([key, value]) => voiceMapAliases(key, value.trim()))
    );
  } catch {
    return {};
  }
}

function voiceMapAliases(key: string, value: string): Array<[string, string]> {
  const normalized = key.trim();
  if (!normalized) return [];
  return [
    [normalized, value],
    [normalized.toLowerCase(), value],
    [slugifyVoiceName(normalized), value]
  ];
}

function readVoiceSettingsFromEnv(): ElevenLabsVoiceSettings {
  return {
    stability:
      readUnitNumber(process.env.ELEVENLABS_STABILITY) ?? DEFAULT_VOICE_SETTINGS.stability,
    similarity_boost:
      readUnitNumber(process.env.ELEVENLABS_SIMILARITY_BOOST)
      ?? DEFAULT_VOICE_SETTINGS.similarity_boost,
    style: readUnitNumber(process.env.ELEVENLABS_STYLE) ?? DEFAULT_VOICE_SETTINGS.style,
    use_speaker_boost:
      readBoolean(process.env.ELEVENLABS_USE_SPEAKER_BOOST)
      ?? DEFAULT_VOICE_SETTINGS.use_speaker_boost
  };
}

function readTtsModeFromEnv(): ElevenLabsTtsMode {
  const value = process.env.ELEVENLABS_TTS_MODE?.trim().toLowerCase();
  return value === "speech" || value === "dialogue" || value === "auto" ? value : "auto";
}

function readTextNormalizationFromEnv(): ElevenLabsTextNormalization | undefined {
  const value = process.env.ELEVENLABS_TEXT_NORMALIZATION?.trim().toLowerCase();
  return value === "auto" || value === "on" || value === "off" ? value : undefined;
}

function readUnitNumber(value: string | undefined): number | undefined {
  const parsed = readFiniteNumber(value);
  if (parsed === undefined) return undefined;
  return clampNumber(parsed, 0, 1);
}

function readPositiveInteger(value: string | undefined): number | undefined {
  const parsed = readFiniteNumber(value);
  if (parsed === undefined || parsed <= 0) return undefined;
  return Math.floor(parsed);
}

function readFiniteNumber(value: string | undefined): number | undefined {
  if (!value?.trim()) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function readBoolean(value: string | undefined): boolean | undefined {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) return undefined;
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  return undefined;
}

function readPercent(value: string | undefined): number | undefined {
  const match = /^(\d+(?:\.\d+)?)%$/u.exec(value?.trim() ?? "");
  if (!match?.[1]) return undefined;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function requiredSetting(value: string | undefined, message: string): string {
  const normalized = value?.trim();
  if (!normalized) {
    throw new Error(message);
  }
  return normalized;
}

function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/u, "");
}

function createDefaultFetch(): ElevenLabsFetch {
  if (typeof globalThis.fetch !== "function") {
    throw new Error("global fetch is required for ElevenLabs TTS.");
  }
  return globalThis.fetch as unknown as ElevenLabsFetch;
}

function looksLikeElevenLabsVoiceId(value: string): boolean {
  return /^[A-Za-z0-9_-]{18,64}$/u.test(value);
}

function slugifyVoiceName(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-|-$/gu, "");
}

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(max, Math.max(min, value));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function safeReadError(response: ElevenLabsFetchResponse): Promise<string> {
  try {
    const text = await response.text();
    return text.replace(/\s+/gu, " ").trim().slice(0, 500) || "empty response body";
  } catch {
    return "unreadable response body";
  }
}
