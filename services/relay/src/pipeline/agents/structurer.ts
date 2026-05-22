import { parseNmd, type AgentEvent } from "@narrio/shared";
import { createVertexGeminiClient, type PipelineLlmClient } from "../llm/vertex.js";
import { retryWithBackoff } from "../retry.js";
import type { BudgetGuard } from "../budget.js";

export interface StructurerInput {
  rawNarrative: string;
  ageRange: string;
  preferences: {
    targetWordCount?: number;
    chapterCount?: number;
    mood?: string;
    title?: string;
    author?: string;
    defaultVoice?: string;
    defaultPace?: number;
    defaultSoundscape?: string;
  };
}

export interface StructurerOutput {
  nmd: string;
  warnings: string[];
  metadata: {
    chapterCount: number;
    wordCount: number;
    detectedCharacters: string[];
  };
}

export interface StructurerOptions {
  llm?: PipelineLlmClient;
  maxAttempts?: number;
  rerunInstruction?: string;
  budget?: BudgetGuard;
  onEvent?: (event: AgentEvent) => void;
  llmRetryAttempts?: number;
}

const DEFAULT_MAX_ATTEMPTS = 2;

const STRUCTURER_PROMPT = `You are Narrio's Structurer. Your job is to take a creator's freeform narrative draft (often a chat log) and turn it into a structured Narrio Markdown story with proper frontmatter and chapter headings.

STORYCRAFT RULES:
- Build the story around one clear protagonist with a want, an obstacle, and a choice.
- Make plot causal: each important beat should happen because of the prior beat or a character decision.
- Establish stakes early. The reader should know what may be lost emotionally, socially, or practically if the protagonist fails.
- Every scene or major paragraph should turn a value: safety to danger, doubt to confidence, distance to closeness, mystery to revelation, or similar.
- Balance suspense and relief. Let curiosity build, then pay it off with a concrete action, reveal, or changed relationship.
- Reveal character through action and dialogue instead of exposition dumps.
- End with a satisfying emotional change, not just an event stopping.
- Avoid generic AI story filler, moralizing lectures, and overused cozy phrases unless the creator explicitly asks for them.

STRICT RULES:
- Output ONLY a single Narrio Markdown document.
- MUST start with YAML frontmatter (three dashes, fields, three dashes).
- Frontmatter fields required: title, author, ageRange, defaultVoice, defaultPace, defaultMood.
- Frontmatter field optional: defaultSoundscape.
- After frontmatter, structure into chapters using "# Chapter N: Title" markers, one per chapter.
- Each chapter must contain at least one paragraph of prose.
- NEVER add inline directives like [emotion: ...] or [whispering] — the Enricher will add those later.
- NEVER add chapter metadata lines (the {mood: ...} lines) — leave them out; the Enricher applies them.
- Keep prose age-appropriate. Avoid violence beyond mild storybook conflict.
- Preserve the creator's voice and intent. Polish prose lightly — do not rewrite their story.

Output strict JSON in this shape with NO surrounding prose or markdown fences:
{
  "nmd": "<the full Narrio Markdown document as a string>",
  "warnings": ["<short warning strings if any chapters are too thin, etc.>"],
  "detectedCharacters": ["<character names you found>"]
}`;

export async function structure(
  input: StructurerInput,
  options: StructurerOptions = {}
): Promise<StructurerOutput> {
  const llm = options.llm ?? createVertexGeminiClient();
  const maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  let retryReason = options.rerunInstruction ?? "";
  let lastError = "";

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const prompt = buildStructurerPrompt(input, retryReason);
    const response = await retryWithBackoff(
      () =>
        llm.generateText({
          model: "gemini-pro",
          prompt,
          temperature: 0.55,
          maxOutputTokens: 8192
        }),
      {
        agentName: "structurer",
        maxAttempts: options.llmRetryAttempts ?? 3,
        ...(options.onEvent ? { onRetry: options.onEvent } : {})
      }
    );
    options.budget?.charge({
      modelName: response.model,
      inputTokens: response.inputTokens ?? estimateTokens(prompt),
      outputTokens: response.outputTokens ?? estimateTokens(response.text),
      agentName: "structurer"
    });

    const parsed = parseStructurerResponse(response.text);
    if (!parsed) {
      retryReason = "Prior response was not valid JSON with the nmd, warnings, and detectedCharacters fields.";
      lastError = retryReason;
      continue;
    }

    try {
      parseNmd(parsed.nmd);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught);
      retryReason = `Prior NMD was not parseable: ${message}`;
      lastError = retryReason;
      continue;
    }

    return {
      nmd: parsed.nmd,
      warnings: parsed.warnings,
      metadata: {
        chapterCount: countChapters(parsed.nmd),
        wordCount: countWords(parsed.nmd),
        detectedCharacters: parsed.detectedCharacters
      }
    };
  }

  throw new Error(`Structurer failed after ${maxAttempts} attempts: ${lastError}`);
}

function buildStructurerPrompt(input: StructurerInput, retryReason: string): string {
  const preferenceLines: string[] = [`Age range: ${input.ageRange}`];
  if (input.preferences.targetWordCount)
    preferenceLines.push(`Target word count: ${input.preferences.targetWordCount}`);
  if (input.preferences.chapterCount)
    preferenceLines.push(`Suggested chapter count: ${input.preferences.chapterCount}`);
  if (input.preferences.mood) preferenceLines.push(`Mood: ${input.preferences.mood}`);
  if (input.preferences.title) preferenceLines.push(`Title: ${input.preferences.title}`);
  if (input.preferences.author) preferenceLines.push(`Author: ${input.preferences.author}`);
  if (input.preferences.defaultVoice) preferenceLines.push(`Voice: ${input.preferences.defaultVoice}`);
  if (input.preferences.defaultPace) preferenceLines.push(`Pace: ${input.preferences.defaultPace}`);
  if (input.preferences.defaultSoundscape)
    preferenceLines.push(`Soundscape: ${input.preferences.defaultSoundscape}`);

  const sections = [
    STRUCTURER_PROMPT,
    "",
    "Story preferences:",
    preferenceLines.map((line) => `- ${line}`).join("\n"),
    "",
    "Creator's draft:",
    "```",
    input.rawNarrative.trim() || "(empty)",
    "```"
  ];

  if (retryReason) {
    sections.push("", `Previous attempt was rejected. Please correct: ${retryReason}`);
  }

  sections.push("", "Respond with strict JSON only.");

  return sections.join("\n");
}

export function parseStructurerResponse(
  raw: string
): { nmd: string; warnings: string[]; detectedCharacters: string[] } | null {
  const candidate = extractJsonBlock(raw);
  try {
    const parsed = JSON.parse(candidate) as {
      nmd?: unknown;
      warnings?: unknown;
      detectedCharacters?: unknown;
    };
    if (typeof parsed.nmd !== "string" || !parsed.nmd.trim()) return null;
    return {
      nmd: parsed.nmd,
      warnings: Array.isArray(parsed.warnings) ? parsed.warnings.filter((w): w is string => typeof w === "string") : [],
      detectedCharacters: Array.isArray(parsed.detectedCharacters)
        ? parsed.detectedCharacters.filter((c): c is string => typeof c === "string")
        : []
    };
  } catch {
    return null;
  }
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

function countChapters(nmd: string): number {
  return (nmd.match(/^#\s+Chapter\b/gmu) ?? []).length;
}

function countWords(nmd: string): number {
  const body = nmd.replace(/^---[\s\S]*?---/u, "");
  return body.split(/\s+/u).filter(Boolean).length;
}

/** Approx 4 chars / token — fallback when the provider doesn't return token counts. */
function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}
