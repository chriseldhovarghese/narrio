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
const placeholderDirectivePattern = /(?:\{[^}]*\}|name\s+of|character\s+name|charec|characte?r)/iu;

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
    const normalized = {
      ...parsed,
      enrichedNmd: normalizeSfxDirectives(normalizeVoiceDirectives(input, parsed.enrichedNmd))
    };

    const validation = validateEnrichedNmd(input.chunkText, normalized.enrichedNmd);
    if (!validation.ok) {
      retryReason = validation.reason ?? "The prior response failed validation.";
      continue;
    }

    return {
      enrichedNmd: normalized.enrichedNmd,
      characterMentions: deriveCharacterMentions(input, normalized),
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
  const unknownDirective = nodes.find((node) => node.type === "directive" && node.kind === "unknown");
  if (unknownDirective?.type === "directive") {
    return {
      ok: false,
      reason: `Unknown narration directive: ${unknownDirective.raw}.`
    };
  }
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

const SFX_CUE_CANONICAL_NAMES: ReadonlySet<string> = new Set([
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

export function normalizeSfxDirectives(enrichedNmd: string): string {
  return enrichedNmd.replace(/\[([a-z][a-z0-9 _-]*)\]/giu, (raw, rawName: string) => {
    const canonical = rawName
      .toLowerCase()
      .replace(/[_-]+/gu, " ")
      .replace(/\s+/gu, " ")
      .trim();
    if (SFX_CUE_CANONICAL_NAMES.has(canonical)) {
      return `[${canonical}]`;
    }
    return raw;
  });
}

export function normalizeVoiceDirectives(input: EnricherInput, enrichedNmd: string): string {
  const voiceMap = buildCharacterVoiceMap(input.characters);
  if (voiceMap.size === 0) {
    return stripBrokenVoiceDirectives(enrichedNmd);
  }

  return stripBrokenVoiceDirectives(enrichedNmd).replace(
    /\[(voice|character|charector|charcter|charater)\s*:\s*([^\]]*)\]/giu,
    (_raw, rawKind: string, rawValue: string) => {
      const value = normalizeDirectiveValue(rawValue);
      if (!value || placeholderDirectivePattern.test(value)) {
        return "";
      }

      const mappedVoice = voiceMap.get(normalizeLookupKey(value));
      if (mappedVoice) {
        return `[voice: ${mappedVoice}]`;
      }

      const normalizedKind = rawKind.toLowerCase();
      if (normalizedKind === "voice" && isLikelyVoiceAlias(value)) {
        return `[voice: ${value}]`;
      }

      return "";
    }
  );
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
- [voice: alias]
- [character: name] only for legacy input; prefer [voice: alias]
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
- [gentle footsteps]
- [door creaks]
- [wind rustling]
- [leaves rustling]
- [soft chime]
- [coin clinks]
- [distant thunder]
- [page turns]
- [heartbeat]
- [applause]
- [clapping]
- [pace: 0.95] through [pace: 1.1]
- [pitch: -2st] or [pitch: +2st]
- [voice: alias]
- [character: name] only for legacy input; prefer [voice: alias]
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
- Use [voice: voiceHint] for character turns when Known characters includes a voiceHint alias.
- Do not output placeholders like [character:{name of character}], [charector:...], or any misspelled voice directive.
- Write multi-word audio tags with spaces, not hyphens or underscores. Use [door creaks], not [door-creaks] or [door_creaks].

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

- Use [voice: voiceHint] immediately before speech or prose that should move to a known character voice.
- The voiceHint must be the exact configured ElevenLabs voice alias from Known characters, such as Bella, Roger, Sarah, Laura, Charlie, Callum, River, Harry, Liam, or George.
- Do not put the story character name inside the voice directive unless that exact character name is also a configured voice alias.
- Do not output placeholders like [character:{name of character}], [charector:...], or any misspelled directive.
- Do not tag every sentence by the same speaker. Tag on the first line of a turn, then tag again only when speaker changes.
- If no listed character is clearly speaking, keep narrator/default voice.
- Do not use [character: ...] for a character who is only mentioned, seen, remembered, or described.

## ElevenLabs V3 Expression Tags

Allowed bare expression tags:
- [whispers], [whispering]
- [laughs], [laughing], [laughs harder], [starts laughing], [giggling], [chuckles]
- [sighs], [sigh], [exhales], [exhales sharply], [inhales deeply], [gasps], [clears throat]
- [curious], [curiously], [sarcastic], [happy], [sad], [crying]
- [excited], [excitedly], [elated]
- [nervous], [thoughtful], [surprised], [appalled], [annoyed]
- [mischievously], [cautiously], [warmly], [softly]
- [gentle footsteps], [footsteps], [door creaks], [wind rustling], [leaves rustling]
- [soft chime], [coin clinks], [distant thunder], [page turns], [heartbeat], [applause], [clapping]

Use tags like ElevenLabs v3 expects: natural-language audio tags in square brackets placed immediately before or just after the line segment they affect.

Good:
[voice: Bella][whispers]"The key is singing," Maya said.

Bad:
[character:{name of character}][whispers][nervous][softly]"The key is singing," Maya said.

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
- Use child-safe ElevenLabs audio tags only. Do not use violent, gross, political, sexual, or profanity-adjacent tags.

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

function buildCharacterVoiceMap(characters: EnricherInput["characters"]): Map<string, string> {
  const map = new Map<string, string>();
  for (const character of characters) {
    const alias = normalizeVoiceAlias(character.voiceHint);
    if (!alias) continue;

    for (const key of [
      character.name,
      slugifyLookupKey(character.name),
      alias,
      slugifyLookupKey(alias)
    ]) {
      const normalized = normalizeLookupKey(key);
      if (normalized) map.set(normalized, alias);
    }
  }
  return map;
}

function stripBrokenVoiceDirectives(value: string): string {
  return value.replace(
    /\[(?:voice|character|charector|charcter|charater)\s*:\s*([^\]]*)\]/giu,
    (raw, rawValue: string) => {
      const value = normalizeDirectiveValue(rawValue);
      return !value || placeholderDirectivePattern.test(value) ? "" : raw;
    }
  );
}

function normalizeDirectiveValue(value: string): string {
  return value.trim().replace(/^["']|["']$/gu, "").replace(/\s+/gu, " ");
}

function normalizeVoiceAlias(value: string | undefined): string | undefined {
  const normalized = normalizeDirectiveValue(value ?? "");
  if (!isLikelyVoiceAlias(normalized)) return undefined;
  return normalized;
}

function isLikelyVoiceAlias(value: string): boolean {
  return /^[A-Za-z][A-Za-z0-9 _-]{0,48}$/u.test(value) && !/[,:]/u.test(value);
}

function normalizeLookupKey(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/gu, " ").trim();
}

function slugifyLookupKey(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-|-$/gu, "");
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
