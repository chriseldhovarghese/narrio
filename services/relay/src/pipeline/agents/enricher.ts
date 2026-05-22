import { readFile } from "node:fs/promises";
import { parseInlineContent, type AgentEvent } from "@narrio/shared";
import { createVertexGeminiClient, type PipelineLlmClient } from "../llm/vertex.js";
import { retryWithBackoff } from "../retry.js";
import type { BudgetGuard } from "../budget.js";

export interface EnricherInput {
  chunkText: string;
  chapterContext: {
    mood: string;
    pace: number;
    ambient: string | null;
  };
  previousChunkTail?: string;
  characters: { name: string; voiceHint: string; description: string }[];
  ageRange: string;
}

export interface EnricherOutput {
  enrichedNmd: string;
  characterMentions: string[];
  expressionDensity: number;
}

export interface EnricherOptions {
  llm?: PipelineLlmClient;
  promptTemplate?: string;
  maxAttempts?: number;
  budget?: BudgetGuard;
  onEvent?: (event: AgentEvent) => void;
  llmRetryAttempts?: number;
}

interface ParsedEnricherResponse {
  enrichedNmd: string;
  characterMentions: string[];
}

interface EnrichedValidation {
  ok: boolean;
  reason?: string;
  directiveCount?: number;
  sentenceCount?: number;
}

const defaultMaxAttempts = 2;

export async function enrich(input: EnricherInput, options: EnricherOptions = {}): Promise<EnricherOutput> {
  const llm = options.llm ?? createVertexGeminiClient();
  const promptTemplate = options.promptTemplate ?? await loadEnricherPromptTemplate();
  const maxAttempts = options.maxAttempts ?? defaultMaxAttempts;
  let retryReason = "";

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const prompt = buildEnricherPrompt(input, promptTemplate, retryReason);
    const response = await retryWithBackoff(
      () =>
        llm.generateText({
          model: "gemini-flash",
          prompt,
          temperature: 0.2,
          maxOutputTokens: 4096
        }),
      {
        agentName: "enricher",
        maxAttempts: options.llmRetryAttempts ?? 3,
        ...(options.onEvent ? { onRetry: options.onEvent } : {})
      }
    );
    options.budget?.charge({
      modelName: response.model,
      inputTokens: response.inputTokens ?? Math.ceil(prompt.length / 4),
      outputTokens: response.outputTokens ?? Math.ceil(response.text.length / 4),
      agentName: "enricher"
    });

    const parsed = parseEnricherResponse(response.text);
    if (!parsed) {
      retryReason = "The prior response was not valid JSON with enrichedNmd and characterMentions.";
      continue;
    }

    const validation = validateEnrichedNmd(input.chunkText, parsed.enrichedNmd);
    if (!validation.ok) {
      retryReason = validation.reason ?? "The prior response failed validation.";
      continue;
    }

    return {
      enrichedNmd: parsed.enrichedNmd,
      characterMentions: deriveCharacterMentions(input, parsed),
      expressionDensity: calculateExpressionDensity(validation.directiveCount ?? 0, validation.sentenceCount ?? 1)
    };
  }

  return {
    enrichedNmd: input.chunkText,
    characterMentions: deriveCharacterMentions(input, { enrichedNmd: input.chunkText, characterMentions: [] }),
    expressionDensity: 0
  };
}

export function validateEnrichedNmd(originalChunkText: string, enrichedNmd: string): EnrichedValidation {
  let nodes;

  try {
    nodes = parseInlineContent(enrichedNmd);
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : "Unable to parse enriched NMD."
    };
  }

  const stripped = nodes
    .filter((node) => node.type === "text")
    .map((node) => node.value)
    .join("");
  const normalizedOriginal = normalizeLineEndings(originalChunkText);

  if (stripped !== normalizedOriginal) {
    return {
      ok: false,
      reason: "Prose preservation failed: stripping directives did not exactly match the input chunk."
    };
  }

  const directiveCount = nodes.filter((node) => node.type === "directive").length;
  const sentenceCount = countSentences(normalizedOriginal);

  if (directiveCount > sentenceCount) {
    return {
      ok: false,
      reason: `Directive density too high: ${directiveCount} directives for ${sentenceCount} sentences.`,
      directiveCount,
      sentenceCount
    };
  }

  return {
    ok: true,
    directiveCount,
    sentenceCount
  };
}

export function parseEnricherResponse(raw: string): ParsedEnricherResponse | null {
  const jsonText = extractJsonObject(raw);
  if (!jsonText) return null;

  try {
    const parsed = JSON.parse(jsonText) as Partial<ParsedEnricherResponse>;
    if (typeof parsed.enrichedNmd !== "string") return null;

    return {
      enrichedNmd: normalizeLineEndings(parsed.enrichedNmd),
      characterMentions: Array.isArray(parsed.characterMentions)
        ? parsed.characterMentions.filter((mention): mention is string => typeof mention === "string")
        : []
    };
  } catch {
    return null;
  }
}

export function buildEnricherPrompt(input: EnricherInput, promptTemplate: string, retryReason = ""): string {
  const hydratedTemplate = promptTemplate.includes("{{narrationFormattingSkill}}")
    ? promptTemplate.replaceAll("{{narrationFormattingSkill}}", defaultNarrationFormattingSkillPrompt)
    : promptTemplate.includes("Narration Formatting Skill")
      ? promptTemplate
    : `${promptTemplate}\n\n${defaultNarrationFormattingSkillPrompt}`;

  return hydratedTemplate
    .replaceAll("{{chapterContext}}", JSON.stringify(input.chapterContext, null, 2))
    .replaceAll("{{charactersJson}}", JSON.stringify(input.characters, null, 2))
    .replaceAll("{{previousChunkTail}}", input.previousChunkTail ?? "(none)")
    .replaceAll("{{ageRange}}", input.ageRange)
    .replaceAll("{{chunkText}}", input.chunkText)
    .replaceAll("{{retryInstruction}}", retryReason ? `Retry because: ${retryReason}` : "");
}

export async function loadEnricherPromptTemplate(): Promise<string> {
  const narrationFormattingSkill = await loadNarrationFormattingSkillPrompt();

  try {
    const promptTemplate = await readFile(new URL("./enricher.prompt.md", import.meta.url), "utf8");
    return promptTemplate.replaceAll("{{narrationFormattingSkill}}", narrationFormattingSkill);
  } catch {
    return defaultRuntimeEnricherPromptTemplate;
  }
}

export async function loadNarrationFormattingSkillPrompt(): Promise<string> {
  try {
    return await readFile(new URL("./narration-formatting.skill.md", import.meta.url), "utf8");
  } catch {
    return defaultNarrationFormattingSkillPrompt;
  }
}

const legacyDefaultEnricherPromptTemplate = `You are Narrio's Enricher agent.

Task:
Add sparse Narrio Markdown inline directives to the provided prose chunk. Do not rewrite, remove, reorder, paraphrase, or correct the prose. The prose must be byte-for-byte identical after all Narrio directives are stripped.

Allowed directives:
- [emotion: curious]
- [whispering]
- [laughing]
- [excited]
- [pace: 0.95] through [pace: 1.1]
- [pitch: -2st] or [pitch: +2st]
- [character: name]
- [pause: short], [pause: medium], [pause: long], or [pause: 500ms]
- [soundscape: rain]
- Sentence boundary marker: ⎵

Rules:
- Return only JSON.
- JSON shape: {"enrichedNmd":"...","characterMentions":["..."]}
- Keep average directive density between 0.3 and 1.0 directives per sentence.
- Prefer no more than one directive per sentence.
- Place directives beside existing text without changing the text.
- Do not add spaces for directives. Example: use [emotion: curious]Ember, not [emotion: curious] Ember.
- If placing a directive between two existing words, keep only the original prose spacing.
- Mention only characters that appear in the chunk.
- Unknown directives are not useful; do not invent new directive names.

Chapter context:
{{chapterContext}}

Known characters:
{{charactersJson}}

Previous chunk tail:
{{previousChunkTail}}

Age range:
{{ageRange}}

Clean prose chunk:
{{chunkText}}

{{retryInstruction}}`;

export const defaultRuntimeEnricherPromptTemplate = `You are Narrio's Enricher agent.

Task:
Add sparse Narrio Markdown inline directives to the provided prose chunk. Do not rewrite, remove, reorder, paraphrase, or correct the prose. The prose must be byte-for-byte identical after all Narrio directives are stripped.

You are the pipeline's narration formatter. The downstream audio renderer is ElevenLabs-first, so speaker changes and expression must be formatted in a way that can become Text to Dialogue turns or Eleven v3 audio tags.

{{narrationFormattingSkill}}

Allowed directives:
- [emotion: curious]
- [whispering]
- [whispers]
- [laughing]
- [laughs]
- [sighs]
- [exhales]
- [gasps]
- [excited]
- [curious]
- [nervous]
- [thoughtful]
- [surprised]
- [mischievously]
- [cautiously]
- [warmly]
- [softly]
- [giggling]
- [footsteps]
- [door-creaks]
- [wind-rustling]
- [leaves-rustling]
- [soft-chime]
- [coin-clinks]
- [distant-thunder]
- [page-turns]
- [heartbeat]
- [pace: 0.95] through [pace: 1.1]
- [pitch: -2st] or [pitch: +2st]
- [character: name]
- [pause: short], [pause: medium], [pause: long], or [pause: 500ms]
- [soundscape: rain]
- Sentence boundary marker: U+23B5

Rules:
- Return only JSON.
- JSON shape: {"enrichedNmd":"...","characterMentions":["..."]}
- Keep average directive density between 0.35 and 1.0 directives per sentence when the scene has action, dialogue, or atmosphere.
- Prefer no more than one directive per sentence.
- Never add directives to more than two consecutive sentences unless the speaker changes.
- Place directives beside existing text without changing the text.
- Do not add spaces for directives. Example: use [emotion: curious]Ember, not [emotion: curious] Ember.
- If placing a directive between two existing words, keep only the original prose spacing.
- Mention only characters that appear in the chunk.
- Unknown directives are not useful; do not invent new directive names.
- Do not use bracketed tags for visible actions or non-audio stage directions.
- Use event tags for audible physical texture only: steps, doors, wind, leaves, chimes, coins, thunder, pages, heartbeat.
- Do not over-explain delivery; the audio text should remain compact because generation is billed by character.

Chapter context:
{{chapterContext}}

Known characters:
{{charactersJson}}

Previous chunk tail:
{{previousChunkTail}}

Age range:
{{ageRange}}

Clean prose chunk:
{{chunkText}}

{{retryInstruction}}`;

export { defaultRuntimeEnricherPromptTemplate as defaultEnricherPromptTemplate };

export const defaultNarrationFormattingSkillPrompt = `# Narration Formatting Skill

Purpose: format already-written prose for ElevenLabs-first narration without changing the prose.

Use this skill when adding narration directives to NMD chunks.

## Core Contract

- Preserve the exact prose. After stripping directives, the chunk must match the input byte-for-byte.
- Add only sparse performance information. Prefer one strong cue over several weak cues.
- Use directives only when they improve delivery, clarify a speaker change, or create a natural listening pause.
- Keep API cost down. Audio tags count as input characters, so do not repeat context, stage directions, or redundant emotion tags.

## Character And Voice Changes

- Use [character: exactName] immediately before speech or prose that should move to a known character voice.
- Use the exact character name from Known characters; do not invent aliases.
- Do not tag every sentence by the same speaker. Tag on the first line of a turn, then tag again only when speaker changes.
- If no listed character is clearly speaking, keep narrator/default voice.
- Do not use [character: ...] for a character who is only mentioned, seen, remembered, or described.

## ElevenLabs V3 Expression Tags

Allowed bare expression tags:
- [whispers], [whispering]
- [laughs], [laughing], [giggling]
- [sighs], [exhales], [gasps]
- [curious], [curiously]
- [excited], [excitedly]
- [nervous], [thoughtful], [surprised]
- [mischievously], [cautiously], [warmly], [softly]
- [footsteps], [door-creaks], [wind-rustling], [leaves-rustling]
- [soft-chime], [coin-clinks], [distant-thunder], [page-turns], [heartbeat]

Use tags like ElevenLabs v3 expects: natural-language audio tags in square brackets placed immediately before or just after the line segment they affect.

Good:
[character: Maya][whispers]"The key is singing," Maya said.

Bad:
[character: Maya][whispers][nervous][softly]"The key is singing," Maya said.

## Pauses And Pacing

- Prefer punctuation already in the prose. Add [pause: 500ms] only for a deliberate beat.
- Use [pause: short], [pause: medium], [pause: long], or [pause: 500ms].
- Use [pace: 0.95] or [pace: 1.05] sparingly for a scene-level shift. Do not use pace for every line.
- Avoid [pitch: ...] unless the prose strongly calls for it.

## Storycraft Awareness

- Tag the emotional turn of a scene, not every emotion.
- Strong places for cues: the first line after danger appears, a confession, a reveal, a choice, a moment of relief, or a comic button.
- Weak places for cues: neutral exposition, repeated action beats, obvious dialogue tags like "she whispered" where the prose already says the delivery.
- Never put non-auditory actions inside brackets. Avoid tags such as [standing], [smiling], [looking around], [music].
- Add 1-3 subtle foley/environment tags per chunk when the prose clearly implies audible action or atmosphere.

## Output

Return strict JSON only:
{"enrichedNmd":"...","characterMentions":["..."]}`;

function extractJsonObject(raw: string): string | null {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)\s*```/u);
  if (fenced?.[1]) return fenced[1].trim();

  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;

  return raw.slice(start, end + 1);
}

function deriveCharacterMentions(input: EnricherInput, parsed: ParsedEnricherResponse): string[] {
  const prose = stripInlineNodes(parsed.enrichedNmd).toLowerCase();
  const requested = new Set(parsed.characterMentions.map((mention) => mention.toLowerCase()));
  const mentions = new Set<string>();

  for (const character of input.characters) {
    const name = character.name.toLowerCase();
    if (requested.has(name) || containsWholeWord(prose, name)) {
      mentions.add(character.name);
    }
  }

  return [...mentions];
}

function stripInlineNodes(value: string): string {
  return parseInlineContent(value)
    .filter((node) => node.type === "text")
    .map((node) => node.value)
    .join("");
}

function containsWholeWord(text: string, word: string): boolean {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\b${escaped}\\b`, "iu").test(text);
}

function calculateExpressionDensity(directiveCount: number, sentenceCount: number): number {
  return directiveCount / Math.max(1, sentenceCount);
}

function countSentences(value: string): number {
  const matches = value.match(/[^.!?]+[.!?]+(?:["')\]]+)?/g);
  return Math.max(1, matches?.length ?? 1);
}

function normalizeLineEndings(value: string): string {
  return value.replace(/\r\n/g, "\n").trim();
}
