import type { ModuleBridges } from "@narrio/shared";
import { extractModuleProseBlocks } from "./ssmlFormatter.js";

export type TtsRenderSegmentKind = "narration" | "sfx";

export interface TtsRenderNarrationSegment {
  kind: "narration";
  text: string;
}

export interface TtsRenderSfxSegment {
  kind: "sfx";
  prompt: string;
  tag: string;
}

export type TtsRenderSegment = TtsRenderNarrationSegment | TtsRenderSfxSegment;

export interface PlanTtsRenderSegmentsInput {
  moduleNmd: string;
  bridges: ModuleBridges;
}

const SFX_CUE_NAMES: ReadonlySet<string> = new Set([
  "applause",
  "clapping",
  "coin clinks",
  "distant thunder",
  "door creaks",
  "footsteps",
  "gentle footsteps",
  "heartbeat",
  "leaves rustling",
  "page turns",
  "soft chime",
  "wind rustling"
]);

const BRACKET_TOKEN_PATTERN = /\[([a-z][a-z0-9 _-]*)(?:\s*:\s*([^\]]+))?\]/giu;

export function planTtsRenderSegments(input: PlanTtsRenderSegmentsInput): TtsRenderSegment[] {
  const source = joinSources(input);
  if (!source.trim()) return [];

  const segments: TtsRenderSegment[] = [];
  let cursor = 0;
  BRACKET_TOKEN_PATTERN.lastIndex = 0;
  let match = BRACKET_TOKEN_PATTERN.exec(source);

  while (match) {
    const sfx = toSfxSegment(match[1] ?? "", match[2]);
    if (sfx) {
      const before = source.slice(cursor, match.index).trim();
      if (before) segments.push({ kind: "narration", text: before });
      segments.push(sfx);
      cursor = match.index + match[0].length;
    }
    match = BRACKET_TOKEN_PATTERN.exec(source);
  }

  const tail = source.slice(cursor).trim();
  if (tail) segments.push({ kind: "narration", text: tail });
  return segments;
}

export function isSfxCueName(value: string): boolean {
  return SFX_CUE_NAMES.has(normalizeBracketName(value));
}

function toSfxSegment(rawName: string, rawValue: string | undefined): TtsRenderSfxSegment | undefined {
  const name = normalizeBracketName(rawName);
  if (SFX_CUE_NAMES.has(name)) {
    return { kind: "sfx", prompt: name, tag: `[${name}]` };
  }
  if (name === "soundscape" && rawValue) {
    const prompt = normalizeBracketName(rawValue);
    if (prompt) return { kind: "sfx", prompt, tag: `[soundscape: ${prompt}]` };
  }
  return undefined;
}

function joinSources(input: PlanTtsRenderSegmentsInput): string {
  const intro = input.bridges.intro?.trim() ?? "";
  const outro = input.bridges.outro?.trim() ?? "";
  const cleanBody = extractModuleProseBlocks(input.moduleNmd).join("\n\n").trim();
  return [intro, cleanBody, outro].filter(Boolean).join("\n\n");
}

function normalizeBracketName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[_-]+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}
