import { compileNmd, parseNmd, type AgentEvent, type CompileNmdResult, type NmdMood } from "@narrio/shared";
import { enrich, type EnricherInput, type EnricherOutput } from "./agents/enricher.js";
import { structure, type StructurerInput, type StructurerOutput } from "./agents/structurer.js";
import { validate, type ValidatorInput, type ValidatorOutput } from "./agents/validator.js";
import { extractPdfText, type ExtractPdfTextOptions, type PdfExtractionResult } from "./extractors/pdf.js";
import type { BudgetGuard } from "./budget.js";

export type GenerationJobStatus =
  | "PENDING"
  | "STRUCTURING"
  | "VALIDATING"
  | "EXTRACTING"
  | "ENRICHING"
  | "COMPILING"
  | "EXPORTING"
  | "PARSING"
  | "PREVIEWING"
  | "PREVIEW_READY"
  | "PUBLISHING"
  | "DONE"
  | "FAILED"
  | "NEEDS_REVIEW";

export interface GenerationJobSkeleton {
  id: string;
  uid: string;
  track: "generate" | "import";
  status: GenerationJobStatus;
}

export interface TrackBImportJob extends GenerationJobSkeleton {
  track: "import";
  fileName: string;
  title?: string;
  author?: string;
  ageRange: string;
  defaultVoice: string;
  defaultPace: number;
  defaultMood: NmdMood;
  defaultSoundscape?: string;
}

export interface PipelineStatusEvent {
  jobId: string;
  status: GenerationJobStatus;
  message: string;
  createdAt: string;
}

export interface RunTrackBImportOptions {
  job: TrackBImportJob;
  file: Uint8Array;
  extraction: ExtractPdfTextOptions;
  enrichChunk?: (input: EnricherInput) => Promise<EnricherOutput>;
  enrichConcurrency?: number;
  chunkMaxCharacters?: number;
  now?: () => Date;
}

export interface RunTrackBImportResult {
  job: TrackBImportJob;
  extraction: PdfExtractionResult;
  chunks: string[];
  enrichedChunks: EnricherOutput[];
  nmd: string;
  compiled: CompileNmdResult;
  events: PipelineStatusEvent[];
}

export function nextPipelineStatus(job: GenerationJobSkeleton): GenerationJobStatus {
  if (job.track === "generate" && job.status === "PENDING") return "STRUCTURING";
  if (job.track === "import" && job.status === "PENDING") return "EXTRACTING";
  return job.status;
}

export interface TrackAGenerateJob extends GenerationJobSkeleton {
  track: "generate";
  ageRange: string;
  defaultVoice: string;
  defaultPace: number;
  defaultMood: NmdMood;
  defaultSoundscape?: string;
  title?: string;
  author?: string;
}

export interface RunTrackAGenerateOptions {
  job: TrackAGenerateJob;
  rawNarrative: string;
  targetWordCount?: number;
  chapterCount?: number;
  mood?: string;
  structureChunk?: (input: StructurerInput) => Promise<StructurerOutput>;
  validateChunk?: (input: ValidatorInput) => Promise<ValidatorOutput>;
  enrichChunk?: (input: EnricherInput) => Promise<EnricherOutput>;
  chunkMaxCharacters?: number;
  maxStructurerReruns?: number;
  now?: () => Date;
  /**
   * Shared budget guard across all agent calls. Throws BudgetExceededError
   * if cumulative token cost crosses the limit. Only applies when no
   * `*Chunk` override is supplied (overrides handle their own budget).
   */
  budget?: BudgetGuard;
  /** Stream of progress / retry / error events from each agent. */
  onEvent?: (event: AgentEvent) => void;
}

export interface CharacterVoiceProfile {
  name: string;
  voiceHint: string;
  description: string;
}

export interface RunTrackAGenerateResult {
  job: TrackAGenerateJob;
  structuredNmd: string;
  validation: ValidatorOutput;
  enrichedNmd: string;
  enrichedChunks: EnricherOutput[];
  compiled: CompileNmdResult;
  events: PipelineStatusEvent[];
  needsReview: boolean;
  rerunCount: number;
}

export async function runTrackAGenerate(
  options: RunTrackAGenerateOptions
): Promise<RunTrackAGenerateResult> {
  const now = options.now ?? (() => new Date());
  const events: PipelineStatusEvent[] = [];
  const emit = (status: GenerationJobStatus, message: string) => {
    events.push({
      jobId: options.job.id,
      status,
      message,
      createdAt: now().toISOString()
    });
  };

  const agentOpts = {
    ...(options.budget ? { budget: options.budget } : {}),
    ...(options.onEvent ? { onEvent: options.onEvent } : {})
  };
  const structureFn: (input: StructurerInput) => Promise<StructurerOutput> =
    options.structureChunk ?? ((input) => structure(input, agentOpts));
  const validateFn: (input: ValidatorInput) => Promise<ValidatorOutput> =
    options.validateChunk ?? ((input) => validate(input, agentOpts));
  const enrichFn: (input: EnricherInput) => Promise<EnricherOutput> =
    options.enrichChunk ?? ((input) => enrich(input, agentOpts));
  const maxReruns = options.maxStructurerReruns ?? 2;

  const preferences: StructurerInput["preferences"] = {
    defaultVoice: options.job.defaultVoice,
    defaultPace: options.job.defaultPace
  };
  if (options.job.title) preferences.title = options.job.title;
  if (options.job.author) preferences.author = options.job.author;
  if (options.job.defaultSoundscape) preferences.defaultSoundscape = options.job.defaultSoundscape;
  if (options.targetWordCount) preferences.targetWordCount = options.targetWordCount;
  if (options.chapterCount) preferences.chapterCount = options.chapterCount;
  if (options.mood) preferences.mood = options.mood;
  else preferences.mood = options.job.defaultMood;

  emit("STRUCTURING", "Structuring chat into a Narrio Markdown story.");
  let structured = await structureFn({
    rawNarrative: options.rawNarrative,
    ageRange: options.job.ageRange,
    preferences
  });

  emit("VALIDATING", "Validating structured story.");
  let validation = await validateFn({
    nmd: structured.nmd,
    ageRange: options.job.ageRange,
    ...(options.targetWordCount ? { targetWordCount: options.targetWordCount } : {})
  });

  let rerunCount = 0;
  let needsReview = false;
  let workingNmd = structured.nmd;

  while (validation.decision !== "approve" && rerunCount < maxReruns) {
    if (validation.decision === "auto_fix" && validation.fixedNmd) {
      emit("VALIDATING", "Validator auto-fixed minor issues.");
      workingNmd = validation.fixedNmd;
      break;
    }

    if (validation.decision === "rerun_structurer") {
      rerunCount += 1;
      emit("STRUCTURING", `Rerunning Structurer (${rerunCount}/${maxReruns}).`);
      structured = await structureFn({
        rawNarrative: options.rawNarrative,
        ageRange: options.job.ageRange,
        preferences
      });
      emit("VALIDATING", "Re-validating.");
      validation = await validateFn({
        nmd: structured.nmd,
        ageRange: options.job.ageRange,
        ...(options.targetWordCount ? { targetWordCount: options.targetWordCount } : {})
      });
      workingNmd = structured.nmd;
      continue;
    }

    // Unexpected state; bail to NEEDS_REVIEW.
    break;
  }

  if (validation.decision !== "approve" && validation.decision !== "auto_fix") {
    needsReview = true;
    emit("NEEDS_REVIEW", "Validator could not approve after retries.");
    return {
      job: { ...options.job, status: "NEEDS_REVIEW" },
      structuredNmd: workingNmd,
      validation,
      enrichedNmd: workingNmd,
      enrichedChunks: [],
      compiled: compileNmd(workingNmd),
      events,
      needsReview,
      rerunCount
    };
  }

  if (validation.decision === "auto_fix" && validation.fixedNmd) {
    workingNmd = validation.fixedNmd;
  }

  emit("ENRICHING", "Enriching chapters with TTS metadata.");
  const enrichedChunks: EnricherOutput[] = [];
  const enrichedNmd = await enrichStructuredNmd(
    workingNmd,
    options,
    enrichFn,
    enrichedChunks,
    buildCharacterVoiceProfiles(structured.metadata.detectedCharacters)
  );

  emit("COMPILING", "Compiling enriched NMD to SSML.");
  const compiled = compileNmd(enrichedNmd);
  emit("DONE", "Track A generation pipeline completed.");

  return {
    job: { ...options.job, status: "DONE" },
    structuredNmd: workingNmd,
    validation,
    enrichedNmd,
    enrichedChunks,
    compiled,
    events,
    needsReview: false,
    rerunCount
  };
}

async function enrichStructuredNmd(
  nmd: string,
  options: RunTrackAGenerateOptions,
  enrichFn: (input: EnricherInput) => Promise<EnricherOutput>,
  capturedChunks: EnricherOutput[],
  characters: CharacterVoiceProfile[] = []
): Promise<string> {
  const document = parseNmd(nmd);
  const frontmatterMatch = nmd.match(/^---[\s\S]*?---/u);
  const lines: string[] = [];
  if (frontmatterMatch) lines.push(frontmatterMatch[0], "");

  for (const chapter of document.chapters) {
    lines.push(`# ${chapter.heading}`);
    const chapterContext = {
      mood: chapter.metadata.mood ?? options.job.defaultMood,
      pace: chapter.metadata.pace ?? options.job.defaultPace,
      ambient: chapter.metadata.ambient ?? options.job.defaultSoundscape ?? null
    };

    let previousTail: string | undefined;
    for (const block of chapter.blocks) {
      const proseChunks = splitTextForEnrichment(block.raw, options.chunkMaxCharacters ?? 2500);
      for (const chunkText of proseChunks) {
        const enriched = await enrichFn({
          chunkText,
          chapterContext,
          ...(previousTail ? { previousChunkTail: previousTail } : {}),
          characters,
          ageRange: options.job.ageRange
        });
        capturedChunks.push(enriched);
        lines.push("", enriched.enrichedNmd.trim());
        previousTail = tail(chunkText, 500);
      }
    }
    lines.push("");
  }

  return lines.join("\n").trim();
}

export function buildCharacterVoiceProfiles(
  characterNames: readonly string[],
  env: Record<string, string | undefined> = process.env
): CharacterVoiceProfile[] {
  const names = [...new Set(characterNames.map((name) => sanitizeCharacterName(name)).filter(Boolean))].slice(0, 12);
  if (names.length === 0) return [];

  const aliases = readCharacterVoiceAliases(env);
  return names.map((name, index) => {
    const voiceHint = aliases[index % aliases.length] ?? slugifyVoiceAlias(name);
    return {
      name,
      voiceHint,
      description: `Story character assigned to ElevenLabs voice alias ${voiceHint}.`
    };
  });
}

export async function runTrackBImport(options: RunTrackBImportOptions): Promise<RunTrackBImportResult> {
  const now = options.now ?? (() => new Date());
  const events: PipelineStatusEvent[] = [];
  const emit = (status: GenerationJobStatus, message: string) => {
    events.push({
      jobId: options.job.id,
      status,
      message,
      createdAt: now().toISOString()
    });
  };

  emit("EXTRACTING", "Extracting PDF text.");
  const extraction = await extractPdfText(options.file, options.extraction);
  const chunks = splitTextForEnrichment(extraction.text, options.chunkMaxCharacters ?? 2500);

  emit("ENRICHING", `Enriching ${chunks.length} extracted chunk${chunks.length === 1 ? "" : "s"}.`);
  const enrichChunk = options.enrichChunk ?? enrich;
  const enrichedChunks = await mapWithConcurrency(
    chunks.map((chunkText, index) => ({
      chunkText,
      previousChunkTail: index > 0 ? tail(chunks[index - 1] ?? "", 500) : undefined
    })),
    normalizeConcurrency(options.enrichConcurrency ?? readPositiveInteger(process.env.NARRIO_IMPORT_ENRICH_CONCURRENCY) ?? 3),
    async ({ chunkText, previousChunkTail }) => enrichChunk({
      chunkText,
      chapterContext: {
        mood: options.job.defaultMood,
        pace: options.job.defaultPace,
        ambient: options.job.defaultSoundscape ?? null
      },
      ...(previousChunkTail ? { previousChunkTail } : {}),
      characters: [],
      ageRange: options.job.ageRange
    })
  );

  emit("COMPILING", "Compiling enriched chunks to Narrio Markdown and SSML.");
  const nmd = assembleTrackBNmd(options.job, enrichedChunks.map((chunk) => chunk.enrichedNmd));
  const compiled = compileNmd(nmd);
  emit("DONE", "Track B import pipeline completed.");

  return {
    job: {
      ...options.job,
      status: "DONE"
    },
    extraction,
    chunks,
    enrichedChunks,
    nmd,
    compiled,
    events
  };
}

export function splitTextForEnrichment(text: string, maxCharacters = 2500): string[] {
  const paragraphs = text
    .split(/\n{2,}/u)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  const chunks: string[] = [];
  let current = "";

  for (const paragraph of paragraphs) {
    const next = current ? `${current}\n\n${paragraph}` : paragraph;
    if (next.length <= maxCharacters) {
      current = next;
      continue;
    }

    if (current) chunks.push(current);
    if (paragraph.length <= maxCharacters) {
      current = paragraph;
      continue;
    }

    chunks.push(...splitLongParagraph(paragraph, maxCharacters));
    current = "";
  }

  if (current) chunks.push(current);
  return chunks;
}

export function assembleTrackBNmd(job: TrackBImportJob, enrichedChunks: string[]): string {
  const title = job.title ?? filenameToTitle(job.fileName);
  const author = job.author ?? "Imported";
  const frontmatter = [
    "---",
    `title: ${sanitizeMetadataValue(title)}`,
    `author: ${sanitizeMetadataValue(author)}`,
    `ageRange: ${sanitizeMetadataValue(job.ageRange)}`,
    `defaultVoice: ${sanitizeMetadataValue(job.defaultVoice)}`,
    `defaultPace: ${job.defaultPace}`,
    `defaultMood: ${job.defaultMood}`,
    ...(job.defaultSoundscape ? [`defaultSoundscape: ${sanitizeMetadataValue(job.defaultSoundscape)}`] : []),
    "---"
  ];

  return [
    ...frontmatter,
    "",
    "# Chapter 1: Imported Story",
    chapterMetadataLine(job),
    "",
    ...enrichedChunks.map((chunk) => chunk.trim()).filter(Boolean)
  ].join("\n").trim();
}

function splitLongParagraph(paragraph: string, maxCharacters: number): string[] {
  const sentences = paragraph.match(/[^.!?]+[.!?]+(?:["')\]]+)?|[^.!?]+$/gu) ?? [paragraph];
  const chunks: string[] = [];
  let current = "";

  for (const sentence of sentences.map((value) => value.trim()).filter(Boolean)) {
    const next = current ? `${current} ${sentence}` : sentence;
    if (next.length <= maxCharacters) {
      current = next;
      continue;
    }

    if (current) chunks.push(current);
    current = sentence;
  }

  if (current) chunks.push(current);
  return chunks;
}

async function mapWithConcurrency<T, U>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<U>
): Promise<U[]> {
  const results = new Array<U>(items.length);
  let cursor = 0;
  const workerCount = Math.min(items.length, normalizeConcurrency(concurrency));

  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (cursor < items.length) {
        const index = cursor;
        cursor += 1;
        const item = items[index];
        if (item === undefined) continue;
        results[index] = await worker(item, index);
      }
    })
  );

  return results;
}

function normalizeConcurrency(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(1, Math.min(6, Math.floor(value)));
}

function readPositiveInteger(value: string | undefined): number | undefined {
  if (!value?.trim()) return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return undefined;
  return Math.floor(parsed);
}

function chapterMetadataLine(job: TrackBImportJob): string {
  const values = [
    `mood: ${job.defaultMood}`,
    `pace: ${job.defaultPace}`,
    ...(job.defaultSoundscape ? [`ambient: ${sanitizeMetadataValue(job.defaultSoundscape)}`] : [])
  ];

  return `{${values.join(", ")}}`;
}

function sanitizeMetadataValue(value: string): string {
  return value.replace(/[\r\n:{}]/g, " ").replace(/\s+/g, " ").trim();
}

function filenameToTitle(fileName: string): string {
  return fileName
    .replace(/\.[^.]+$/u, "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim() || "Imported Story";
}

function tail(value: string, maxCharacters: number): string {
  return value.length <= maxCharacters ? value : value.slice(value.length - maxCharacters);
}

function readCharacterVoiceAliases(env: Record<string, string | undefined>): string[] {
  const explicit = parseAliasList(env.NARRIO_CHARACTER_VOICE_ALIASES ?? env.ELEVENLABS_CHARACTER_VOICE_ALIASES);
  if (explicit.length > 0) return explicit;

  const mapAliases = readAliasesFromVoiceMap(env);
  if (mapAliases.length > 0) return mapAliases;

  return ["Bella", "Roger", "Sarah", "Laura", "Charlie", "Callum", "River", "Harry", "Liam"];
}

function parseAliasList(value: string | undefined): string[] {
  if (!value?.trim()) return [];
  return [...new Set(
    value
      .split(",")
      .map((entry) => sanitizeVoiceAlias(entry))
      .filter(Boolean)
  )];
}

function readAliasesFromVoiceMap(env: Record<string, string | undefined>): string[] {
  const raw = env.ELEVENLABS_VOICE_MAP_JSON ?? env.ELEVENLABS_VOICE_MAP;
  if (!raw?.trim()) return [];

  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return [];
    const defaultVoiceIds = new Set([
      env.ELEVENLABS_VOICE_ID_DEFAULT,
      env.ELEVENLABS_DEFAULT_VOICE_ID,
      env.ELEVENLABS_VOICE_ID
    ].map((value) => value?.trim()).filter((value): value is string => Boolean(value)));

    const aliases: string[] = [];
    for (const [key, value] of Object.entries(parsed)) {
      const alias = sanitizeVoiceAlias(key);
      if (!alias || isReservedVoiceAlias(alias)) continue;
      if (typeof value === "string" && defaultVoiceIds.has(value.trim())) continue;
      aliases.push(alias);
    }
    return [...new Set(aliases)];
  } catch {
    return [];
  }
}

function sanitizeCharacterName(value: string): string {
  return value.replace(/[\r\n:[\]{}]/gu, " ").replace(/\s+/gu, " ").trim().slice(0, 80);
}

function sanitizeVoiceAlias(value: string): string {
  const normalized = value.replace(/[\r\n:[\]{}]/gu, " ").replace(/\s+/gu, " ").trim();
  return /^[A-Za-z][A-Za-z0-9 _-]{0,48}$/u.test(normalized) ? normalized : "";
}

function isReservedVoiceAlias(alias: string): boolean {
  return ["default", "narrator", "narrator warm", "narrator-warm", "narrator soft", "narrator-soft"].includes(
    alias.toLowerCase()
  );
}

function slugifyVoiceAlias(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-|-$/gu, "") || "character";
}
