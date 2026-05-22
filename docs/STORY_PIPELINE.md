# Narrio — Story Pipeline (Design)

> The agentic framework that turns any input — a creator's chat, a scanned PDF, an EPUB — into a Narrio-ready, TTS-enriched, narrate-able story. The Enricher is the keystone; everything else feeds it.

---

## 1. Two-track design

A single pipeline with a branching front end and a shared back end.

```
                 ┌─────────────────────────────────────────────────┐
                 │  /create entry point                            │
                 │  ├─ "Generate with AI"  ─────────────► Track A │
                 │  └─ "Import file"       ─────────────► Track B │
                 └─────────────────────────────────────────────────┘

Track A (generated)        Track B (imported)
──────────────────         ──────────────────
Chat (Gemini Pro)          Text extraction
       │                   ├─ EPUB/TXT (existing)
       │                   └─ PDF + OCR (new)
       ▼                          │
 ┌─────────────┐                  │
 │ Structurer  │ Gemini Pro       │
 │   agent     │                  │
 └─────┬───────┘                  │
       ▼                          │
 ┌─────────────┐                  │
 │  Validator  │ Gemini Flash     │
 │    agent    │                  │
 └─────┬───────┘                  │
       │                          │
       └──────────┬───────────────┘
                  ▼
          ┌───────────────┐
          │   Enricher    │ Gemini Flash, per-chunk
          │   agent       │ (shared keystone)
          └───────┬───────┘
                  ▼
   Narrio Markdown (.nmd) — the canonical artifact
                  │
       ┌──────────┼───────────┐
       ▼          ▼           ▼
   Export to   Export to   Feed into main parser
     .md         .pdf      (chunk → embed → TTS)
```

**Track A** ("Generate with AI") runs all three agents. Stories are short (≤20k words), creative, fallible — every agent earns its keep.

**Track B** ("Import file") skips Structurer & Validator. Published books are already structured and trusted; we only run the **Enricher** on each chunk to layer in emotion, pacing, and expression metadata.

Both tracks converge on **Narrio Markdown (.nmd)** — a single canonical format that the parser, the relay, and the export tools all understand.

---

## 2. Narrio Markdown (.nmd) — the canonical format

A creator-readable, machine-parseable superset of Markdown. Designed to compile cleanly to ElevenLabs v3 audio tags + SSML at TTS time. Creators never see SSML; the relay translates.

### 2.1 Block-level metadata

YAML-like frontmatter per **story** and per **chapter**.

```nmd
---
title: The Curious Dragon
author: AI Studio (Narrio Generated) | or Original Author
ageRange: 5-9
defaultVoice: narrator-warm
defaultPace: 1.0
defaultMood: cozy
defaultSoundscape: hearth
---

# Chapter 1: The Cave
{mood: cozy, pace: 0.95, ambient: hearth}

Deep inside a quiet mountain, a small dragon named Ember slept...

# Chapter 2: The Storm
{mood: dramatic, pace: 1.05, ambient: rain}

A great wind shook the mountain. Ember opened one eye...
```

**Story frontmatter fields:**
| Field | Required | Notes |
|---|---|---|
| `title` | yes | Display title |
| `author` | yes | "AI Studio (Narrio Generated)" for Track A |
| `ageRange` | yes | Drives validator's vocabulary check |
| `defaultVoice` | yes | ElevenLabs voiceId or Narrio preset name |
| `defaultPace` | yes | 0.85–1.15 |
| `defaultMood` | yes | `cozy | dramatic | whispered | bedtime` |
| `defaultSoundscape` | optional | One of `AmbientId` |

**Chapter metadata** (the `{...}` line directly after `# Chapter N`) overrides the defaults for that chapter only. Any subset of `mood`, `pace`, `ambient`, `voice` is valid.

### 2.2 Inline directives

Embedded in prose. All directives are square-bracketed and lowercase.

| Directive | Example | Compiles to |
|---|---|---|
| Emotion | `[emotion: curious]` | ElevenLabs v3 audio tag `[curious]` |
| Expression | `[whispers]`, `[laughs]`, `[sighs]`, `[curious]`, `[excited]` | Pass-through as ElevenLabs v3 audio tag |
| Pace | `[pace: 1.1]` | SSML `<prosody rate="1.1">` until next pace directive |
| Pitch | `[pitch: -2st]` | SSML `<prosody pitch="-2st">` |
| Character | `[character: dragon]` | Switches to the voice mapped to `dragon` in characters table (Phase 2) |
| Pause | `[pause: short]` / `[pause: 500ms]` | SSML `<break time="...">` (short=300, medium=600, long=1200) |
| Soundscape | `[soundscape: rain]` | Relay starts/crossfades ambient layer |
| Sentence break | `⎵` | Natural pause + sentence boundary marker for caption sync |

**Example enriched paragraph:**

```nmd
Ember peered out of the cave. [emotion: curious]
"Hello?" she called. [character: dragon] [pace: 0.95]
⎵
[pause: medium] [whispering] The wind whispered back, but said nothing she understood.
```

### 2.3 Compilation rules

The relay's `nmd → SSML` compiler in `services/relay/src/tts/nmdCompiler.ts`:

1. **Block-level metadata** sets defaults for the whole chunk being narrated.
2. **Inline directives** apply forward until overridden or the chapter ends.
3. **Multiple directives on one line** apply in order: `[character: X] [emotion: Y]` switches voice first, then attaches emotion.
4. **Unknown directives** are silently stripped (forward-compatibility) and logged for review.
5. **The compiler is pure** — same `.nmd` always produces same SSML. No randomness, no LLM calls.

A reference SSML output is shown in `STORY_PIPELINE_IMPLEMENTATION.md §Test fixtures`.

### 2.4 Why this format

- **Readable**: a creator can open a `.nmd` file and understand what's happening without docs.
- **Editable**: the live chat document and the export are the same file; no lossy conversions.
- **Versioned**: stored as plain text in Storage; diffable; future-proof.
- **Provider-agnostic**: narration uses ElevenLabs first and OpenAI TTS as fallback; if we replace the primary TTS later, only the compiler and provider adapter change.
- **Backend-agnostic**: the agent layer stays on Vertex AI; the story format does not care which model family backs Structurer, Validator, or Enricher.

---

## 3. Agents

Each agent is a stateless function with a typed input/output contract. Agents do not call each other directly — the **Orchestrator** sequences them and passes the shared scratchpad.

All agents live in `services/relay/src/pipeline/agents/`.

### 3.1 Structurer (Track A only)

**Purpose**: Turn a chat conversation (or freeform draft) into a structured story with chapters, frontmatter, and clean prose. **No TTS metadata yet** — that's the Enricher's job.

**Model**: Gemini 1.5 Pro (high-quality narrative).

**Input**:
```ts
interface StructurerInput {
  rawNarrative: string;       // Full chat output concatenated or freeform draft
  ageRange: string;           // e.g. "5-7"
  preferences: {
    targetWordCount?: number; // 1000-20000
    chapterCount?: number;    // Recommended; LLM may deviate ±1
    mood?: string;
    title?: string;           // If creator already named it
  };
}
```

**Output**:
```ts
interface StructurerOutput {
  nmd: string;                // Full .nmd with frontmatter + chapter blocks, NO inline directives
  warnings: string[];         // e.g. "Chapter 2 is only 60 words; consider expanding"
  metadata: {
    chapterCount: number;
    wordCount: number;
    detectedCharacters: string[];
  };
}
```

**Re-run conditions** (Validator may request):
- "Chapter N is incoherent — regenerate"
- "Word count below target by >30%"
- "Vocabulary too advanced for ageRange"

### 3.2 Validator (Track A only)

**Purpose**: Sanity-check the structured story. Cheap pass; runs in seconds. Either approves, auto-fixes, or requests Structurer re-run.

**Model**: Gemini 1.5 Flash (cheap, fast).

**Input**:
```ts
interface ValidatorInput {
  nmd: string;
  ageRange: string;
  targetWordCount?: number;
}
```

**Output**:
```ts
interface ValidatorOutput {
  decision: 'approve' | 'auto_fix' | 'rerun_structurer';
  fixedNmd?: string;          // If decision === 'auto_fix'
  rerunInstructions?: string; // If decision === 'rerun_structurer'
  checks: {
    coherenceOk: boolean;
    vocabularyOk: boolean;
    structureOk: boolean;
    wordCountOk: boolean;
  };
  issues: { severity: 'info' | 'warn' | 'error'; message: string }[];
}
```

**What it checks**:
- All chapters non-empty
- Frontmatter fields all present
- No broken references (a character introduced and never re-used flags `warn`, not `error`)
- Reading level (Flesch-Kincaid against `ageRange`)
- No content policy violations (violence, profanity, age-inappropriate themes)
- No hallucinated meta-commentary ("Here is your story:" left in the prose)

**Auto-fix scope**: punctuation, dangling whitespace, missing frontmatter fields (fill with defaults), leftover model meta-commentary. Never rewrites prose.

**Rerun loop guard**: max 2 reruns. After that, marks job `needs_review` and surfaces to creator.

### 3.3 Enricher (Track A + Track B — the keystone)

**Purpose**: Take clean prose (.nmd without inline directives) and layer in emotion, pace, expression, and pause directives chunk by chunk. **This is the agent that runs on every story regardless of origin.**

**Model**: Gemini 1.5 Flash (cheap; runs per-chunk so cost scales linearly with book length).

**Input**:
```ts
interface EnricherInput {
  chunkText: string;          // Single chunk (~300-500 words)
  chapterContext: {
    mood: string;
    pace: number;
    ambient: string | null;
  };
  previousChunkTail?: string; // Last 2 sentences of prior chunk, for continuity
  characters: { name: string; voiceHint: string; description: string }[];
  ageRange: string;
}
```

**Output**:
```ts
interface EnricherOutput {
  enrichedNmd: string;        // Same prose, with [emotion: X], [pause: ...], etc. injected
  characterMentions: string[]; // Characters identified in this chunk (for later voice mapping)
  expressionDensity: number;  // 0..1, for cost monitoring (high = excessive tagging)
}
```

**Guardrails**:
- Enricher MUST NOT alter prose words. Only inject directives between or alongside existing text.
- A diff check before/after stripping directives must show 100% prose match. Any deviation → reject + retry once.
- Maximum 1 inline directive per sentence (prevents over-tagging that disrupts narration flow).

### 3.4 Why not one big agent

Tempting to ask Gemini Pro to do everything in one call. We reject this because:

1. **Validation matters**: Catching incoherent output requires a separate critic. A single agent that judges its own work is unreliable.
2. **Cost discipline**: Enrichment on a long book would be prohibitive with Pro; Flash is 10× cheaper and the task is bounded enough that Flash is sufficient.
3. **Debuggability**: When a story comes out wrong, we know exactly which agent broke.
4. **Tracking**: Per-agent latency and token cost are first-class observability metrics.

---

## 4. Orchestrator

A single Node service in `services/relay/src/pipeline/orchestrator.ts`. Runs as part of the relay (no separate deployment in Phase 1). For long-running jobs (full-book enrichment) it spawns Cloud Tasks for parallelism.

### 4.1 Job lifecycle (state machine)

```
States:
  PENDING            Job created, waiting for inputs
  STRUCTURING        Track A: Structurer running
  VALIDATING         Track A: Validator running
  EXTRACTING         Track B: PDF/EPUB/TXT extraction + OCR
  ENRICHING          Per-chunk enrichment running (both tracks)
  COMPILING          .nmd assembled, SSML reference compiled, ready for export
  EXPORTING          Generating .md and .pdf artifacts
  PARSING            Handing off to main parser (chunk + embed + characters)
  DONE               Available in Library/Studio
  FAILED             Unrecoverable; surface to creator
  NEEDS_REVIEW       Validator gave up after 2 retries; creator must edit manually

Events:
  START, CHAT_FINALIZED, FILE_UPLOADED,
  STRUCTURER_DONE, VALIDATOR_APPROVED, VALIDATOR_REJECTED,
  ENRICHER_CHUNK_DONE, ENRICHER_ALL_DONE,
  EXPORT_DONE, PARSER_DONE, ERROR, RETRY
```

### 4.2 Scratchpad

A Firestore document at `users/{uid}/generationJobs/{jobId}` holds shared state across agents.

```ts
interface GenerationJob {
  id: string;
  uid: string;
  track: 'generate' | 'import';
  status: JobStatus;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  startedAt: Timestamp | null;
  completedAt: Timestamp | null;

  // Inputs
  input: {
    sourcePath?: string;       // Track B: Storage path to uploaded file
    sourceFormat?: 'pdf' | 'epub' | 'txt';
    chatThreadId?: string;     // Track A: reference to chat thread
    preferences: StructurerInput['preferences'] & { ageRange: string };
  };

  // Intermediate artifacts
  scratchpad: {
    extractedText?: string;       // Track B post-OCR
    structuredNmd?: string;       // Post-Structurer
    validatedNmd?: string;        // Post-Validator
    enrichedNmd?: string;         // Post-Enricher (final canonical form)
    rerunRequests: {              // Cross-agent communication
      from: string;
      to: string;
      reason: string;
      at: Timestamp;
    }[];
    issues: ValidatorOutput['issues'];
  };

  // Final outputs (Storage paths)
  outputs: {
    nmdPath?: string;             // gs://.../generated/{jobId}.nmd
    mdPath?: string;              // gs://.../generated/{jobId}.md
    pdfPath?: string;             // gs://.../generated/{jobId}.pdf
    storyId?: string;             // Once parsed into the main system
  };

  // Cost & telemetry
  telemetry: {
    structurerTokens: number;
    validatorTokens: number;
    enricherTokens: number;
    totalCostUSD: number;
    durationMs: number;
    rerunCount: number;
  };

  error: { phase: JobStatus; message: string; recoverable: boolean } | null;
}
```

### 4.3 Agent-to-agent communication

Agents do not call each other. The orchestrator reads each agent's output, decides the next step based on the FSM + the agent's `decision` field, and writes the scratchpad. If Agent X wants Agent Y to re-run with new instructions, X appends a `rerunRequest` to the scratchpad. The orchestrator honors it (subject to retry limits).

This is deliberately simple — no message bus, no pub/sub, no LangGraph. Just FSM + Firestore. Cheap, debuggable, easy to replay a failed job.

### 4.4 Replay & debug

Every job is fully replayable from the scratchpad. The orchestrator never deletes intermediate artifacts. A creator (or engineer) can:
- Re-run the Enricher only, against the existing structured story
- Re-run the Validator with different `ageRange`
- Fork a job from any intermediate state

In `apps/web/src/routes/StudioDetail.tsx`, a small "Pipeline" tab shows the scratchpad + per-agent runs as a timeline (similar to `ParseEvents` for the main parser).

---

## 5. Cost model

**May 2026 update:** separate the writing pipeline from audio rendering. The Gemini writing agents below are cheap; ElevenLabs narration is the dominant variable cost once modules are rendered.

Current ElevenLabs API pricing:

| Use case | Pricing basis | Practical estimate |
|---|---:|---:|
| Flash/Turbo TTS | $0.05 per 1,000 characters | About $0.13-$0.18 per 3-minute module |
| Multilingual v2 / Eleven v3 TTS | $0.10 per 1,000 characters | About $0.27-$0.36 per 3-minute module |
| First 3 rendered v3 modules | Same as above | About $0.80-$1.10 at story creation |
| 5,000-word full v3 story | Same as above | About $2.75-$3.50 if fully rendered |
| Realtime Speech Engine | $0.08 per additional call minute, burst $0.16/min | Use only for interactive sessions, not pre-rendered modules |

Cost controls:
- Render only the first 3 modules on story creation; lazy-render the rest from playback progress.
- Cache rendered audio by `(moduleId, textHash, voiceId, model, voiceSettings)`.
- Use Flash/Turbo for low-stakes previews, Eleven v3 for final expressive dialogue.
- Keep Enricher tags sparse because audio tags count as text characters.
- Prefer paragraph or turn-level regeneration over whole-module regeneration.

| Job type | Avg. word count | Structurer | Validator | Enricher | **Total est.** |
|---|---|---|---|---|---|
| Generated short story | 5,000 | $0.04 | $0.005 | $0.015 | **~$0.06** |
| Generated novella | 20,000 | $0.15 | $0.02 | $0.06 | **~$0.23** |
| Imported picture book | 5,000 | — | — | $0.015 | **~$0.015** |
| Imported chapter book | 50,000 | — | — | $0.15 | **~$0.15** |
| Imported novel | 200,000 | — | — | $0.60 | **~$0.60** |

(Estimates based on Gemini Pro at ~$3.50/1M tokens, Flash at ~$0.35/1M tokens, average 1.3 tokens per word, generous I/O overhead. Refresh quarterly.)

**Per-user soft caps** (enforced in orchestrator before job starts):
- Free tier: $1/month → ~3 short generations or 6 chapter-book imports
- Paid tier: $10/month → ~30 generations or 60 book imports
- Hard cap: refuse the job with a friendly message; never silently overcharge.

OCR cost for PDFs is bundled in a separate budget (see §6) — small relative to LLM cost.

---

## 6. PDF ingestion (Track B prerequisite)

`services/relay/src/pipeline/extractors/pdf.ts`:

1. **Try text extraction first** with `pdf-parse` (fast, free). If the extracted text is < 100 chars per page on average, assume scanned and proceed to OCR.
2. **OCR fallback**: Google Cloud Vision API `documentTextDetection`. Costs $1.50 per 1,000 pages. For a 200-page novel, that's $0.30 — small.
3. **Layout normalization**: strip headers/footers (heuristic: identical text on >50% of pages), preserve paragraph breaks, collapse multiple newlines.
4. **Encoding sanity**: detect language, normalize quotes/dashes, flag pages with extraction confidence <0.7 for the live log.
5. **Output**: plain text passed forward to the Enricher track exactly as EPUB/TXT extraction does today.

OCR results are cached at `gs://.../users/{uid}/ocr-cache/{fileHash}.txt` so re-runs are free.

---

## 7. Data model additions

Append to `DATA_MODEL.md` (formal merge happens in the implementation phase):

```
users/{uid}/generationJobs/{jobId}              GenerationJob (see §4.2)
  └─ messages/{messageId}                       Chat history (Track A only)
      ChatMessage { role, content, createdAt, modelUsed, tokens }
  └─ agentRuns/{runId}                          Audit trail per agent invocation
      AgentRun { agent, input, output, durationMs, tokens, cost, error }
```

Storage:
```
users/{uid}/generated/{jobId}.nmd               Canonical artifact
users/{uid}/generated/{jobId}.md                Markdown export (no Narrio directives)
users/{uid}/generated/{jobId}.pdf               PDF export
users/{uid}/ocr-cache/{fileHash}.txt            Cached OCR
```

---

## 8. Export pipeline

Both `.md` and `.pdf` are derived from `.nmd` deterministically. No re-running agents.

- **`.md` export**: strip all Narrio inline directives `[...]` and block metadata `{...}`. Keep frontmatter (as YAML), chapter headings, prose. The result is portable to any markdown reader.
- **`.pdf` export**: render the `.nmd` through a styled HTML template (Playfair Display headings, Lora body, watermark in footer). Reuse `recall.ai/utils/notetakerPdfExport.ts` pattern (puppeteer or jsPDF). Embed the cover thumbnail on page 1.

PDF generation runs in a Firebase Function (not the relay) — it's a one-shot, memory-heavy job that benefits from per-invocation scaling.

---

## 9. Integration with the main parser

After export, the orchestrator dispatches a `parseStory` job that:
1. Reads the `.nmd` from Storage
2. Strips Narrio inline directives (for chunk text) but **preserves them in a parallel `Chunk.directives` field** so the relay can re-apply them at TTS time
3. Runs the existing 4-phase parser (extract → chunk → characters → embed) per `PIPELINES.md`
4. Final `Story` document includes `Story.sourceJobId` linking back to the generation job

This means the existing parser doesn't need to know Narrio Markdown exists — directives are split off before chunking, recombined at narration time.

---

## 10. Open questions (deferred to implementation)

- **Voice mapping for characters**: how does `[character: dragon]` resolve to an ElevenLabs voiceId? Per-story override table, or global pool? *Likely: per-story `Story.characterVoices: Record<characterId, voiceId>` defaulting to `null` → falls back to narrator voice.*
- **Multi-language**: NMD is English-only in Phase 1. Adding Spanish requires Validator's reading-level model swap and an SSML `<voice xml:lang>` directive.
- **Re-enrichment**: if a creator changes `voiceConfig.mood` post-shelving, do we re-run the Enricher? *Likely no — mood is a default that the compiler applies dynamically; only re-enrich on explicit "regenerate expressions" action.*
- **Chat thread branching**: can a creator fork a chat to try a different direction? *Phase 1: no, linear thread. Phase 2: branching like Gemini Canvas.*
