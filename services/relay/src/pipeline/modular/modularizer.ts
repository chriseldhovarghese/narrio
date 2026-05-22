import {
  MODULE_MAX_DURATION_SEC,
  MODULE_MIN_DURATION_SEC,
  MODULE_TARGET_DURATION_SEC,
  parseNmd,
  stripNarrioDirectives,
  type ModuleSpec,
  type Mood,
  type NmdDocument
} from "@narrio/shared";
import { createVertexGeminiClient } from "../llm/vertex.js";
import { buildModularizerPrompt } from "./prompts.js";
import type { LlmModuleSlice, ModularizerInput, ModularizerOptions, TextUnit } from "./types.js";

const WORDS_PER_SECOND_ESTIMATE = 2.6;
export const MAX_MODULE_NMD_CHARACTERS = 1_600;
export const MAX_LLM_MODULARIZER_NMD_CHARACTERS = 60_000;
const MAX_NAME_LENGTH = 64;
const FALLBACK_NAMES = [
  "The Opening Thread",
  "A Doorway Changes",
  "The Hidden Turn",
  "Lanterns In Motion",
  "The Quiet Crossing",
  "A Signal In The Dark",
  "The Bright Resolve",
  "An Answer Draws Near",
  "The Final Light",
  "Homeward Echoes"
] as const;

const SUPPORTED_MOODS: readonly Mood[] = [
  "cozy",
  "dramatic",
  "whispered",
  "bedtime",
  "playful",
  "ominous",
  "warm",
  "calm",
  "neutral"
];

export async function modularizeNmd(
  input: ModularizerInput,
  options: ModularizerOptions = {}
): Promise<ModuleSpec[]> {
  const nmd = normalizeNmd(input.nmd);
  if (!nmd.trim()) throw new Error("Modularizer requires a non-empty NMD string.");

  const targetDurationSec = normalizeTargetDuration(input.targetDurationSec);
  const parsedDocument = parseDocumentSafely(nmd);
  const defaultMood = parsedDocument?.frontmatter.defaultMood ?? "neutral";
  const llm = options.llm ?? createVertexGeminiClient();

  if (nmd.length <= MAX_LLM_MODULARIZER_NMD_CHARACTERS) {
    try {
      const prompt = buildModularizerPrompt({
        nmd,
        storyId: input.storyId,
        targetDurationSec,
        minDurationSec: MODULE_MIN_DURATION_SEC,
        maxDurationSec: MODULE_MAX_DURATION_SEC
      });
      const response = await llm.generateText({
        model: "gemini-pro",
        prompt,
        temperature: 0.2,
        maxOutputTokens: options.maxOutputTokens ?? 4096
      });
      const slices = parseModularizerResponse(response.text);
      const modules = slices ? validateModuleSlices(slices, nmd, defaultMood) : null;
      if (modules) return modules;
    } catch {
      // Invalid or unavailable LLM output should never block the backend pipeline.
    }
  }

  return buildFallbackModules(nmd, targetDurationSec, defaultMood);
}

export const modularizer = modularizeNmd;

export function parseModularizerResponse(raw: string): LlmModuleSlice[] | null {
  const candidate = extractJsonBlock(raw);
  try {
    const parsed: unknown = JSON.parse(candidate);
    const modulesValue = Array.isArray(parsed)
      ? parsed
      : isRecord(parsed) && Array.isArray(parsed.modules)
        ? parsed.modules
        : null;
    if (!modulesValue) return null;

    const modules: LlmModuleSlice[] = [];
    for (const item of modulesValue) {
      if (!isRecord(item)) return null;
      const name = item.name;
      const summary = item.summary;
      const mood = item.mood;
      const characters = item.characters;
      const startNmdIndex = item.startNmdIndex;
      const endNmdIndex = item.endNmdIndex;

      if (
        typeof name !== "string"
        || typeof summary !== "string"
        || typeof mood !== "string"
        || !isMood(mood)
        || !Array.isArray(characters)
        || !characters.every((character): character is string => typeof character === "string")
        || typeof startNmdIndex !== "number"
        || typeof endNmdIndex !== "number"
        || !Number.isInteger(startNmdIndex)
        || !Number.isInteger(endNmdIndex)
      ) {
        return null;
      }

      modules.push({
        name,
        summary,
        mood,
        characters,
        startNmdIndex,
        endNmdIndex
      });
    }

    return modules.length > 0 ? modules : null;
  } catch {
    return null;
  }
}

export function validateModuleSlices(
  slices: readonly LlmModuleSlice[],
  nmd: string,
  defaultMood: Mood = "neutral"
): ModuleSpec[] | null {
  if (slices.length === 0) return null;
  const sorted = [...slices].sort((left, right) => left.startNmdIndex - right.startNmdIndex);
  const seenNames = new Set<string>();
  const modules: ModuleSpec[] = [];
  let expectedStart = 0;

  for (const [index, slice] of sorted.entries()) {
    if (
      slice.startNmdIndex !== expectedStart
      || slice.endNmdIndex <= slice.startNmdIndex
      || slice.endNmdIndex > nmd.length
    ) {
      return null;
    }

    const bodyNmd = nmd.slice(slice.startNmdIndex, slice.endNmdIndex);
    if (bodyNmd.length > MAX_MODULE_NMD_CHARACTERS) {
      return null;
    }
    modules.push({
      order: index + 1,
      name: normalizeName(slice.name, index, bodyNmd, seenNames),
      summary: normalizeSummary(slice.summary, bodyNmd),
      mood: isMood(slice.mood) ? slice.mood : defaultMood,
      characters: normalizeCharacters(slice.characters),
      startNmdIndex: slice.startNmdIndex,
      endNmdIndex: slice.endNmdIndex,
      bodyNmd
    });
    expectedStart = slice.endNmdIndex;
  }

  return expectedStart === nmd.length ? modules : null;
}

function buildFallbackModules(nmd: string, targetDurationSec: number, defaultMood: Mood): ModuleSpec[] {
  const units = collectTextUnits(nmd);
  const totalWords = Math.max(1, countWords(stripNarrioDirectives(nmd)));
  const targetWords = Math.max(1, Math.round(targetDurationSec * WORDS_PER_SECOND_ESTIMATE));
  const minWords = Math.max(1, MODULE_MIN_DURATION_SEC * WORDS_PER_SECOND_ESTIMATE);
  const maxWords = Math.max(minWords, MODULE_MAX_DURATION_SEC * WORDS_PER_SECOND_ESTIMATE);
  const desiredCount = chooseModuleCount(totalWords, targetWords, minWords, maxWords);
  const wordsPerModule = Math.max(1, Math.ceil(totalWords / desiredCount));
  const ranges: Array<{ start: number; end: number }> = [];
  let start = 0;
  let words = 0;
  let remainingWords = totalWords;

  for (const unit of units) {
    if (unit.start > start && unit.end - start > MAX_MODULE_NMD_CHARACTERS) {
      ranges.push({ start, end: unit.start });
      start = unit.start;
      remainingWords -= words;
      words = 0;
    }

    words += unit.wordCount;
    const modulesLeftAfterClose = desiredCount - ranges.length - 1;
    const canClose =
      modulesLeftAfterClose > 0
      && words >= wordsPerModule
      && remainingWords - words >= Math.min(minWords, wordsPerModule) * modulesLeftAfterClose;
    const mustClose = modulesLeftAfterClose > 0 && words >= maxWords;
    const tooLongForTts = unit.end - start >= MAX_MODULE_NMD_CHARACTERS;

    if (canClose || mustClose || tooLongForTts) {
      ranges.push({ start, end: unit.end });
      start = unit.end;
      remainingWords -= words;
      words = 0;
    }
  }

  if (start < nmd.length) {
    ranges.push({ start, end: nmd.length });
  }

  const seenNames = new Set<string>();
  return ranges.map((range, index) => {
    const bodyNmd = nmd.slice(range.start, range.end);
    return {
      order: index + 1,
      name: normalizeName("", index, bodyNmd, seenNames),
      summary: summarizeBody(bodyNmd),
      mood: inferMood(bodyNmd, defaultMood),
      characters: extractCharacters(bodyNmd),
      startNmdIndex: range.start,
      endNmdIndex: range.end,
      bodyNmd
    };
  });
}

function collectTextUnits(nmd: string): TextUnit[] {
  const units: TextUnit[] = [];
  const paragraphBreakPattern = /\n{2,}/gu;
  let start = 0;
  let match = paragraphBreakPattern.exec(nmd);

  while (match) {
    const end = match.index + match[0].length;
    pushUnit(units, nmd, start, end);
    start = end;
    match = paragraphBreakPattern.exec(nmd);
  }

  pushUnit(units, nmd, start, nmd.length);
  return units.length > 0 ? units : [{ start: 0, end: nmd.length, wordCount: countWords(nmd) }];
}

function pushUnit(units: TextUnit[], nmd: string, start: number, end: number): void {
  if (end <= start) return;
  const text = nmd.slice(start, end);
  if (text.length <= MAX_MODULE_NMD_CHARACTERS) {
    units.push({
      start,
      end,
      wordCount: Math.max(1, countWords(stripNarrioDirectives(text)))
    });
    return;
  }

  for (const unit of splitLongUnit(nmd, start, end)) {
    units.push(unit);
  }
}

function splitLongUnit(nmd: string, start: number, end: number): TextUnit[] {
  const units: TextUnit[] = [];
  let cursor = start;

  while (cursor < end) {
    const hardLimit = Math.min(end, cursor + MAX_MODULE_NMD_CHARACTERS);
    const splitAt = chooseSplitPoint(nmd, cursor, hardLimit, end);
    units.push({
      start: cursor,
      end: splitAt,
      wordCount: Math.max(1, countWords(stripNarrioDirectives(nmd.slice(cursor, splitAt))))
    });
    cursor = splitAt;
  }

  return units;
}

function chooseSplitPoint(nmd: string, start: number, hardLimit: number, absoluteEnd: number): number {
  if (hardLimit >= absoluteEnd) return absoluteEnd;

  const window = nmd.slice(start, hardLimit);
  const boundaries = [
    window.lastIndexOf("\n\n"),
    window.lastIndexOf(". "),
    window.lastIndexOf("? "),
    window.lastIndexOf("! "),
    window.lastIndexOf("; "),
    window.lastIndexOf(", "),
    window.lastIndexOf(" ")
  ].filter((index) => index >= Math.floor(MAX_MODULE_NMD_CHARACTERS * 0.55));

  const relative = Math.max(...boundaries);
  if (Number.isFinite(relative) && relative > 0) {
    const boundary = start + relative + (window[relative] === "\n" ? 2 : 1);
    if (boundary > start && boundary <= hardLimit) return boundary;
  }

  return hardLimit;
}

function chooseModuleCount(totalWords: number, targetWords: number, minWords: number, maxWords: number): number {
  const byTarget = Math.max(1, Math.round(totalWords / targetWords));
  const minCountForMaxDuration = Math.max(1, Math.ceil(totalWords / maxWords));
  const maxCountForMinDuration = Math.max(minCountForMaxDuration, Math.floor(totalWords / minWords) || 1);
  return clampInteger(byTarget, minCountForMaxDuration, maxCountForMinDuration);
}

function normalizeTargetDuration(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return MODULE_TARGET_DURATION_SEC;
  return clampInteger(Math.round(value), MODULE_MIN_DURATION_SEC, MODULE_MAX_DURATION_SEC);
}

function normalizeNmd(nmd: string): string {
  return nmd.replace(/\r\n/g, "\n");
}

function parseDocumentSafely(nmd: string): NmdDocument | null {
  try {
    return parseNmd(nmd);
  } catch {
    return null;
  }
}

function normalizeName(candidate: string, index: number, bodyNmd: string, seenNames: Set<string>): string {
  const fromCandidate = cleanName(candidate);
  const fromHeading = cleanName(extractHeadingName(bodyNmd));
  const fromBody = cleanName(extractBodyName(bodyNmd));
  const fallback = FALLBACK_NAMES[index % FALLBACK_NAMES.length] ?? FALLBACK_NAMES[0];
  const chosen = [fromCandidate, fromHeading, fromBody, fallback].find((name) => name && !isGenericName(name)) ?? fallback;
  const unique = uniqueName(chosen, index, seenNames);
  seenNames.add(unique.toLowerCase());
  return unique;
}

function cleanName(value: string): string {
  return titleCase(
    value
      .replace(/^chapter\s+\d+\s*:?\s*/iu, "")
      .replace(/\s+/gu, " ")
      .trim()
  ).slice(0, MAX_NAME_LENGTH).trim();
}

function extractHeadingName(bodyNmd: string): string {
  const heading = bodyNmd.match(/^#\s+(.+)$/mu)?.[1] ?? "";
  return heading;
}

function extractBodyName(bodyNmd: string): string {
  const text = stripNarrioDirectives(bodyNmd)
    .replace(/^---[\s\S]*?---/u, "")
    .replace(/^#+\s+/gmu, "")
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
    .split(/\s+/u)
    .filter(Boolean)
    .slice(0, 5)
    .join(" ");
  return text;
}

function uniqueName(name: string, index: number, seenNames: Set<string>): string {
  if (!seenNames.has(name.toLowerCase())) return name;
  const suffix = index + 1;
  const base = name.length > MAX_NAME_LENGTH - 4 ? name.slice(0, MAX_NAME_LENGTH - 4).trim() : name;
  return `${base} ${suffix}`;
}

function isGenericName(name: string): boolean {
  return /^(chapter|part|module|section|scene)\b(?:\s+\d+)?(?:\s+\w+)?$/iu.test(name)
    || /^chapter\s+\d+\s+part\s+\d+$/iu.test(name);
}

function normalizeSummary(candidate: string, bodyNmd: string): string {
  const summary = candidate.trim().replace(/\s+/gu, " ");
  return summary ? summary.slice(0, 240) : summarizeBody(bodyNmd);
}

function summarizeBody(bodyNmd: string): string {
  const text = stripNarrioDirectives(bodyNmd)
    .replace(/^---[\s\S]*?---/u, "")
    .replace(/^#+\s+.+$/gmu, "")
    .replace(/\s+/gu, " ")
    .trim();
  const firstSentence = text.match(/^[^.!?]+[.!?]/u)?.[0] ?? text;
  return firstSentence.slice(0, 220).trim() || "A concise story module.";
}

function inferMood(bodyNmd: string, defaultMood: Mood): Mood {
  const metadataMood = bodyNmd.match(/\{\s*[^}]*mood\s*:\s*([^,}]+)[^}]*\}/iu)?.[1]?.trim();
  return metadataMood && isMood(metadataMood) ? metadataMood : defaultMood;
}

function normalizeCharacters(characters: readonly string[]): string[] {
  return [...new Set(characters.map((character) => character.trim()).filter(Boolean))].slice(0, 12);
}

function extractCharacters(bodyNmd: string): string[] {
  const matches = bodyNmd.matchAll(/\[character:([^\]]+)\]/giu);
  return normalizeCharacters([...matches].map((match) => match[1] ?? ""));
}

function countWords(text: string): number {
  return text.split(/\s+/u).filter((word) => /\p{L}|\p{N}/u.test(word)).length;
}

function titleCase(value: string): string {
  return value.replace(/\p{L}[\p{L}'-]*/gu, (word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());
}

function extractJsonBlock(text: string): string {
  const trimmed = text.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) return trimmed;
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/u);
  if (fenceMatch?.[1]) return fenceMatch[1].trim();
  const objectStart = trimmed.indexOf("{");
  const objectEnd = trimmed.lastIndexOf("}");
  if (objectStart !== -1 && objectEnd > objectStart) return trimmed.slice(objectStart, objectEnd + 1);
  const arrayStart = trimmed.indexOf("[");
  const arrayEnd = trimmed.lastIndexOf("]");
  if (arrayStart !== -1 && arrayEnd > arrayStart) return trimmed.slice(arrayStart, arrayEnd + 1);
  return trimmed;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isMood(value: string): value is Mood {
  return (SUPPORTED_MOODS as readonly string[]).includes(value);
}

function clampInteger(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
