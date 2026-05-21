import type { ModuleBridges, ModuleSpec } from "@narrio/shared";
import { createVertexGeminiClient, type PipelineLlmClient } from "../llm/vertex.js";
import { retryWithBackoff } from "../retry.js";
import { buildBridgeWriterPrompt } from "./bridgePrompts.js";

export interface BridgeWriterInput {
  module: ModuleSpec;
  previousModuleSummaries: string[];
  storyContext: string;
}

export type BridgeTextGenerator = (prompt: string) => Promise<string>;

export interface BridgeWriterOptions {
  llm?: PipelineLlmClient;
  generate?: BridgeTextGenerator;
  maxAttempts?: number;
}

const DEFAULT_MAX_ATTEMPTS = 2;
const MIN_BRIDGE_WORDS = 30;
const MAX_BRIDGE_WORDS = 60;
const RECAP_MARKERS = ["previously", "last time", "so far", "before this", "where we left"];

export async function writeModuleBridges(
  input: BridgeWriterInput,
  options: BridgeWriterOptions = {}
): Promise<ModuleBridges> {
  const maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  let lastError = "Bridge writer did not run.";

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const prompt = buildBridgeWriterPrompt(input);
    const raw = await generateBridgeText(prompt, options);
    const parsed = parseBridgeWriterResponse(raw);
    if (!parsed) {
      lastError = "Bridge writer response was not valid JSON with intro and outro strings.";
      continue;
    }

    const normalized = normalizeBridges(parsed);
    const validation = validateModuleBridges(input, normalized);
    if (validation.ok) return normalized;
    lastError = validation.reason;
  }

  throw new Error(`Bridge writer failed after ${maxAttempts} attempt(s): ${lastError}`);
}

export const generateModuleBridges = writeModuleBridges;

export function parseBridgeWriterResponse(raw: string): ModuleBridges | null {
  const candidate = extractJsonBlock(raw);
  try {
    const parsed = JSON.parse(candidate) as { intro?: unknown; outro?: unknown };
    if (typeof parsed.intro !== "string" || typeof parsed.outro !== "string") return null;
    if (!parsed.intro.trim() || !parsed.outro.trim()) return null;
    return {
      intro: parsed.intro,
      outro: parsed.outro
    };
  } catch {
    return null;
  }
}

export function validateModuleBridges(
  input: BridgeWriterInput,
  bridges: ModuleBridges
): { ok: true } | { ok: false; reason: string } {
  if (!bridges.intro.trim() || !bridges.outro.trim()) {
    return { ok: false, reason: "Intro and outro are required." };
  }

  const introWords = countWords(bridges.intro);
  const outroWords = countWords(bridges.outro);
  if (
    introWords < MIN_BRIDGE_WORDS ||
    outroWords < MIN_BRIDGE_WORDS ||
    introWords > MAX_BRIDGE_WORDS ||
    outroWords > MAX_BRIDGE_WORDS
  ) {
    return { ok: false, reason: `Each bridge must be ${MIN_BRIDGE_WORDS}-${MAX_BRIDGE_WORDS} words.` };
  }

  if (isOpeningModule(input.module, input.previousModuleSummaries) && containsRecapMarker(bridges.intro)) {
    return { ok: false, reason: "Opening module intro used recap language." };
  }

  if (!isOpeningModule(input.module, input.previousModuleSummaries) && !referencesPriorContext(bridges.intro, input.previousModuleSummaries)) {
    return { ok: false, reason: "Later module intro did not reference prior-module context." };
  }

  if (repeatsBody(bridges.intro, input.module.bodyNmd) || repeatsBody(bridges.outro, input.module.bodyNmd)) {
    return { ok: false, reason: "Bridge repeats distinctive wording from the module body." };
  }

  return { ok: true };
}

async function generateBridgeText(prompt: string, options: BridgeWriterOptions): Promise<string> {
  if (options.generate) return options.generate(prompt);

  const llm = options.llm ?? createVertexGeminiClient();
  const response = await retryWithBackoff(
    () =>
      llm.generateText({
        model: "gemini-flash",
        prompt,
        temperature: 0.45,
        maxOutputTokens: 700
      }),
    {
      agentName: "bridge-writer",
      maxAttempts: 3
    }
  );
  return response.text;
}

function normalizeBridges(bridges: ModuleBridges): ModuleBridges {
  return {
    intro: normalizeBridgeText(bridges.intro),
    outro: normalizeBridgeText(bridges.outro)
  };
}

function normalizeBridgeText(text: string): string {
  return text.replace(/\s+/gu, " ").trim();
}

function isOpeningModule(module: ModuleSpec, previousModuleSummaries: string[]): boolean {
  return module.order <= 1 || previousModuleSummaries.length === 0;
}

function containsRecapMarker(text: string): boolean {
  const normalized = text.toLowerCase();
  return RECAP_MARKERS.some((marker) => normalized.includes(marker));
}

function referencesPriorContext(intro: string, previousModuleSummaries: string[]): boolean {
  const introTokens = meaningfulTokens(intro);
  if (introTokens.size === 0) return false;
  return previousModuleSummaries.some((summary) =>
    [...meaningfulTokens(summary)].some((token) => introTokens.has(token))
  );
}

function repeatsBody(bridge: string, bodyNmd: string): boolean {
  const bridgeWords = normalizedWords(bridge);
  const bodyWords = normalizedWords(stripNmdDirectives(bodyNmd));
  if (bridgeWords.length < 6 || bodyWords.length < 6) return false;

  const bodyPhrases = new Set<string>();
  for (let index = 0; index <= bodyWords.length - 6; index += 1) {
    bodyPhrases.add(bodyWords.slice(index, index + 6).join(" "));
  }

  for (let index = 0; index <= bridgeWords.length - 6; index += 1) {
    if (bodyPhrases.has(bridgeWords.slice(index, index + 6).join(" "))) return true;
  }

  return false;
}

function meaningfulTokens(text: string): Set<string> {
  return new Set(
    normalizedWords(text).filter((word) =>
      word.length >= 4 && !STOP_WORDS.has(word)
    )
  );
}

function normalizedWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/'/gu, "")
    .match(/[a-z0-9]+/gu) ?? [];
}

function countWords(text: string): number {
  return normalizedWords(text).length;
}

function stripNmdDirectives(text: string): string {
  return text
    .replace(/^---[\s\S]*?---/u, " ")
    .replace(/\[[^\]]+\]/gu, " ")
    .replace(/<[^>]+>/gu, " ");
}

function extractJsonBlock(text: string): string {
  const trimmed = text.trim();
  if (trimmed.startsWith("{")) return trimmed;
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/u);
  if (fenceMatch?.[1]) return fenceMatch[1].trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start !== -1 && end > start) return trimmed.slice(start, end + 1);
  return trimmed;
}

const STOP_WORDS = new Set([
  "about",
  "after",
  "again",
  "also",
  "and",
  "away",
  "back",
  "before",
  "between",
  "came",
  "come",
  "could",
  "down",
  "each",
  "even",
  "from",
  "have",
  "here",
  "into",
  "just",
  "like",
  "little",
  "made",
  "more",
  "next",
  "once",
  "only",
  "over",
  "said",
  "some",
  "soon",
  "still",
  "story",
  "than",
  "that",
  "their",
  "them",
  "then",
  "there",
  "they",
  "this",
  "through",
  "time",
  "toward",
  "under",
  "until",
  "very",
  "were",
  "what",
  "when",
  "where",
  "while",
  "with",
  "would",
  "your"
]);
