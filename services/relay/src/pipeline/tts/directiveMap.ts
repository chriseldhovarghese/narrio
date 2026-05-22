import { normalizePauseValue } from "@narrio/shared";

export type SsmlMood =
  | "cozy"
  | "dramatic"
  | "whispered"
  | "bedtime"
  | "curious"
  | "excited"
  | "laughing";

export interface ProsodyAttributes {
  rate?: string;
  pitch?: string;
  volume?: string;
}

export interface FormatterState {
  voice?: string;
  prosody: ProsodyAttributes;
}

export interface ParsedDirective {
  name: string;
  value?: string;
  attributes: Readonly<Record<string, string>>;
  closing: boolean;
  selfClosing: boolean;
  syntax: "bracket" | "tag";
}

const MOOD_PROSODY: Readonly<Record<SsmlMood, ProsodyAttributes>> = {
  cozy: { rate: "95%", pitch: "-1st", volume: "soft" },
  dramatic: { rate: "92%", pitch: "-2st", volume: "medium" },
  whispered: { rate: "85%", pitch: "-3st", volume: "x-soft" },
  bedtime: { rate: "88%", pitch: "-2st", volume: "soft" },
  curious: { rate: "103%", pitch: "+1st" },
  excited: { rate: "108%", pitch: "+2st", volume: "loud" },
  laughing: { rate: "105%", pitch: "+1st" }
};

const NAMED_RATES = new Set(["x-slow", "slow", "medium", "fast", "x-fast", "default"]);
const NAMED_PITCHES = new Set(["x-low", "low", "medium", "high", "x-high", "default"]);
const NAMED_VOLUMES = new Set(["silent", "x-soft", "soft", "medium", "loud", "x-loud", "default"]);
const AUDIO_EVENT_TAGS = new Set([
  "applause",
  "clapping",
  "clears throat",
  "coin clinks",
  "distant thunder",
  "door creaks",
  "footsteps",
  "gentle footsteps",
  "gulps",
  "heartbeat",
  "inhales deeply",
  "leaves rustling",
  "long pause",
  "page turns",
  "short pause",
  "soft chime",
  "swallows",
  "wind rustling"
]);

export function applyBracketDirective(
  directive: ParsedDirective,
  state: FormatterState
): { state: FormatterState; ssml?: string } {
  const value = directive.value?.trim();

  switch (directive.name) {
    case "pause":
      return { state, ssml: renderBreak(value ?? "medium") };
    case "voice":
    case "character":
    case "charector": {
      const voice = sanitizeVoiceName(value);
      return { state: { ...state, ...(voice ? { voice } : {}) } };
    }
    case "pace": {
      const rate = sanitizeRate(value);
      return { state: mergeProsody(state, rate ? { rate } : {}) };
    }
    case "pitch": {
      const pitch = sanitizePitch(value);
      return { state: mergeProsody(state, pitch ? { pitch } : {}) };
    }
    case "volume": {
      const volume = sanitizeVolume(value);
      return { state: mergeProsody(state, volume ? { volume } : {}) };
    }
    case "prosody":
      return { state: mergeProsody(state, parseProsodyValue(value)) };
    case "mood":
    case "emotion":
      return { state: mergeProsody(state, moodProsody(value)) };
    case "cozy":
    case "dramatic":
    case "bedtime":
    case "whispered":
      return { state: mergeProsody(state, MOOD_PROSODY[directive.name]) };
    case "curious":
      return { state: mergeProsody(state, MOOD_PROSODY.curious), ssml: renderAudioTag(directive.name) };
    case "whispering":
    case "whispers":
    case "whisper":
      return { state: mergeProsody(state, MOOD_PROSODY.whispered), ssml: renderAudioTag(directive.name) };
    case "laughing":
    case "laughs":
    case "laughs harder":
    case "starts laughing":
    case "giggling":
    case "chuckles":
    case "wheezing":
    case "snorts":
      return { state: mergeProsody(state, MOOD_PROSODY.laughing), ssml: renderAudioTag(directive.name) };
    case "excited":
    case "excitedly":
    case "elated":
      return { state: mergeProsody(state, MOOD_PROSODY.excited), ssml: renderAudioTag(directive.name) };
    case "curiously":
      return { state: mergeProsody(state, MOOD_PROSODY.curious), ssml: renderAudioTag(directive.name) };
    case "sighs":
    case "sigh":
    case "frustrated sigh":
    case "exhales":
    case "exhales sharply":
      return { state: mergeProsody(state, { rate: "90%", pitch: "-1st", volume: "soft" }), ssml: renderAudioTag(directive.name) };
    case "gasps":
    case "happy gasp":
    case "surprised":
      return { state: mergeProsody(state, { rate: "104%", pitch: "+1st" }), ssml: renderAudioTag(directive.name) };
    case "crying":
    case "sad":
      return { state: mergeProsody(state, { rate: "88%", pitch: "-2st", volume: "soft" }), ssml: renderAudioTag(directive.name) };
    case "happy":
    case "cheerfully":
      return { state: mergeProsody(state, { rate: "104%", pitch: "+1st" }), ssml: renderAudioTag(directive.name) };
    case "angry":
    case "annoyed":
    case "appalled":
      return { state: mergeProsody(state, { rate: "104%", pitch: "+1st", volume: "loud" }), ssml: renderAudioTag(directive.name) };
    case "sarcastic":
    case "muttering":
    case "quizzically":
    case "indecisive":
      return { state: mergeProsody(state, { rate: "97%", pitch: "-1st" }), ssml: renderAudioTag(directive.name) };
    case "nervous":
    case "cautiously":
      return { state: mergeProsody(state, { rate: "96%", pitch: "+1st", volume: "soft" }), ssml: renderAudioTag(directive.name) };
    case "thoughtful":
    case "softly":
      return { state: mergeProsody(state, { rate: "92%", pitch: "-1st", volume: "soft" }), ssml: renderAudioTag(directive.name) };
    case "mischievously":
      return { state: mergeProsody(state, { rate: "103%", pitch: "+1st" }), ssml: renderAudioTag(directive.name) };
    case "warmly":
      return { state: mergeProsody(state, MOOD_PROSODY.cozy), ssml: renderAudioTag(directive.name) };
    case "footsteps":
    case "door-creaks":
    case "door creaks":
    case "wind-rustling":
    case "wind rustling":
    case "leaves-rustling":
    case "leaves rustling":
    case "soft-chime":
    case "soft chime":
    case "coin-clinks":
    case "coin clinks":
    case "distant-thunder":
    case "distant thunder":
    case "page-turns":
    case "page turns":
    case "heartbeat":
    case "gentle footsteps":
      return { state, ssml: renderAudioTag(directive.name.replaceAll("-", " ")) };
    case "soundscape":
      return value ? { state, ssml: renderAudioTag(sanitizeAudioTag(value)) } : { state };
    default:
      if (AUDIO_EVENT_TAGS.has(directive.name)) {
        return { state, ssml: renderAudioTag(directive.name) };
      }
      return { state };
  }
}

export function applyTagDirective(directive: ParsedDirective, state: FormatterState): FormatterState {
  switch (directive.name) {
    case "voice": {
      const voice = sanitizeVoiceName(directive.attributes.name ?? directive.attributes.voice);
      return { ...state, ...(voice ? { voice } : {}) };
    }
    case "prosody":
      return mergeProsody(state, sanitizeProsodyAttributes(directive.attributes));
    case "mood":
      return mergeProsody(state, moodProsody(directive.attributes.name ?? directive.value));
    default:
      return state;
  }
}

export function renderBreak(value: string): string {
  return `<break time="${escapeSsmlAttribute(sanitizeBreakTime(value))}"/>`;
}

function renderAudioTag(value: string): string {
  return `${escapeSsmlText(`[${value}]`)} `;
}

function sanitizeAudioTag(value: string): string {
  return value
    .trim()
    .replace(/[^\p{L}\p{N}\s,'-]/gu, "")
    .replace(/\s+/gu, " ")
    .slice(0, 80) || "soft ambience";
}

export function renderTextWithState(value: string, state: FormatterState): string {
  if (!value) return "";

  const escaped = escapeSsmlText(value);
  const prosodyAttrs = renderProsodyAttributes(state.prosody);
  const withProsody = prosodyAttrs ? `<prosody ${prosodyAttrs}>${escaped}</prosody>` : escaped;

  if (!state.voice) {
    return withProsody;
  }

  return `<voice name="${escapeSsmlAttribute(state.voice)}">${withProsody}</voice>`;
}

export function escapeSsmlText(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function escapeSsmlAttribute(value: string): string {
  return escapeSsmlText(value).replaceAll('"', "&quot;");
}

export function sanitizeVoiceName(value: string | undefined): string | undefined {
  const normalized = value?.trim().replace(/\s+/gu, " ");
  if (!normalized) return undefined;
  return normalized.slice(0, 120);
}

export function sanitizeBreakTime(value: string): string {
  const normalized = normalizePauseValue(value).trim().toLowerCase();
  if (/^\d+(?:\.\d+)?(?:ms|s)$/u.test(normalized)) {
    return normalized;
  }

  return "300ms";
}

export function sanitizeProsodyAttributes(
  attributes: Readonly<Record<string, string>>
): ProsodyAttributes {
  const rate = sanitizeRate(attributes.rate);
  const pitch = sanitizePitch(attributes.pitch);
  const volume = sanitizeVolume(attributes.volume);
  return {
    ...(rate ? { rate } : {}),
    ...(pitch ? { pitch } : {}),
    ...(volume ? { volume } : {})
  };
}

export function parseDirectiveToken(raw: string): ParsedDirective | undefined {
  if (raw.startsWith("[") && raw.endsWith("]")) {
    return parseBracketDirective(raw);
  }

  if (raw.startsWith("<") && raw.endsWith(">")) {
    return parseTagDirective(raw);
  }

  return undefined;
}

function parseBracketDirective(raw: string): ParsedDirective {
  const inner = raw.slice(1, -1).trim();
  const separatorIndex = inner.indexOf(":");
  const name = (separatorIndex === -1 ? inner : inner.slice(0, separatorIndex))
    .trim()
    .toLowerCase()
    .replace(/\s+/gu, " ");
  const value = separatorIndex === -1 ? undefined : inner.slice(separatorIndex + 1).trim();

  return {
    name,
    ...(value ? { value } : {}),
    attributes: {},
    closing: false,
    selfClosing: false,
    syntax: "bracket"
  };
}

function parseTagDirective(raw: string): ParsedDirective | undefined {
  const match = /^<\/?\s*([a-z][a-z-]*)\b([^>]*)>$/iu.exec(raw);
  if (!match) return undefined;

  const name = match[1]?.toLowerCase();
  if (!name || !["voice", "pause", "break", "mood", "prosody"].includes(name)) {
    return undefined;
  }

  const rawAttributes = match[2] ?? "";
  return {
    name,
    attributes: parseAttributes(rawAttributes),
    closing: /^<\//u.test(raw),
    selfClosing: /\/\s*>$/u.test(raw) || name === "pause" || name === "break",
    syntax: "tag"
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
      attributes[key] = value;
    }
    match = pattern.exec(raw);
  }

  return attributes;
}

function sanitizeRate(value: string | undefined): string | undefined {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) return undefined;
  if (NAMED_RATES.has(normalized)) return normalized;
  if (/^\d+(?:\.\d+)?%$/u.test(normalized)) return normalized;
  if (/^(?:0(?:\.\d+)?|1(?:\.\d+)?|2(?:\.0+)?)$/u.test(normalized)) {
    return `${Math.round(Number(normalized) * 100)}%`;
  }
  return undefined;
}

function sanitizePitch(value: string | undefined): string | undefined {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) return undefined;
  if (NAMED_PITCHES.has(normalized)) return normalized;
  if (/^[+-]?\d+(?:\.\d+)?(?:st|hz|%)$/u.test(normalized)) return normalized;
  return undefined;
}

function sanitizeVolume(value: string | undefined): string | undefined {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) return undefined;
  if (NAMED_VOLUMES.has(normalized)) return normalized;
  if (/^[+-]?\d+(?:\.\d+)?db$/u.test(normalized)) return normalized;
  return undefined;
}

function parseProsodyValue(value: string | undefined): ProsodyAttributes {
  if (!value) return {};
  return sanitizeProsodyAttributes(parseAttributes(value));
}

function moodProsody(value: string | undefined): ProsodyAttributes {
  const normalized = value?.trim().toLowerCase();
  if (!normalized || !isSsmlMood(normalized)) {
    return {};
  }

  return MOOD_PROSODY[normalized];
}

function mergeProsody(state: FormatterState, prosody: ProsodyAttributes): FormatterState {
  return {
    ...state,
    prosody: {
      ...state.prosody,
      ...prosody
    }
  };
}

function renderProsodyAttributes(attributes: ProsodyAttributes): string {
  return [
    attributes.rate ? `rate="${escapeSsmlAttribute(attributes.rate)}"` : undefined,
    attributes.pitch ? `pitch="${escapeSsmlAttribute(attributes.pitch)}"` : undefined,
    attributes.volume ? `volume="${escapeSsmlAttribute(attributes.volume)}"` : undefined
  ]
    .filter((value): value is string => Boolean(value))
    .join(" ");
}

function isSsmlMood(value: string): value is SsmlMood {
  return Object.hasOwn(MOOD_PROSODY, value);
}
