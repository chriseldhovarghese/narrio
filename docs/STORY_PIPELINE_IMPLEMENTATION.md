# Narrio — Story Pipeline Implementation Plan

> The Story Pipeline (see `STORY_PIPELINE.md`) lands in **eight ordered phases (0a–0h)** before the original Phase 1a roadmap begins. Each phase ends with something demonstrable end-to-end. The Enricher is built first because it's the keystone — every other phase plugs into it.

---

## Sequencing principle

Build vertically, not horizontally. A phase is done when *one story* can travel end-to-end through the parts built so far. We do not build all extractors, then all agents, then all exports. We build the thinnest line through the system and thicken it.

## Phase overview

| Phase | Lands | Demo at end of phase |
|---|---|---|
| 0a | Narrio Markdown spec + SSML compiler | Hand-write a `.nmd` snippet, compile to SSML, play through ElevenLabs |
| 0b | Enricher agent (standalone) | Feed clean prose in, get NMD with directives out |
| 0c | PDF ingestion + OCR + Enricher chain | Upload a scanned PDF, watch chunks get enriched |
| 0d | Chat UI + Vertex AI hookup | Chat with Gemini in a Canvas-style UI, see doc update live |
| 0e | Structurer + Validator agents + Orchestrator | Hit "Finalize" on a chat, watch agents run in sequence |
| 0f | Full generation loop with retries | Stress-test the rerun mechanic; deliberately bad chat → still recoverable |
| 0g | PDF + MD export | Export a finished story; verify in iBooks / Marked / Acrobat |
| 0h | Hand-off to main parser | Generated story appears as a normal book in the Library |

Each phase is **roughly 2–4 days**, total ~3 weeks before Phase 1a Week 1 starts.

---

## Phase 0a — Narrio Markdown spec & compiler

**Goal**: a frozen `.nmd` format with a deterministic compiler to ElevenLabs v3 audio tags + SSML. No agents, no UI, no LLMs. Pure parser/compiler with full test coverage.

### Deliverables

| File | Purpose |
|---|---|
| `packages/shared/src/nmd/spec.ts` | Frozen tag list, directive types, character-set rules |
| `packages/shared/src/nmd/parser.ts` | Parse `.nmd` string → AST (frontmatter, chapters, blocks, directives) |
| `packages/shared/src/nmd/compiler.ts` | AST → `{ssml: string; ambientCues: AmbientCue[]; captionMarks: Mark[]}` |
| `packages/shared/src/nmd/parser.test.ts` | 30+ unit tests covering every directive + every combinator |
| `packages/shared/src/nmd/fixtures/` | 5 hand-written `.nmd` files + their expected SSML output |

### Acceptance

- All fixture files round-trip: parse → compile → expected SSML byte-for-byte.
- Unknown directives are stripped + logged, not errored.
- The compiler is pure: feeding it the same `.nmd` twice produces identical SSML.
- A live ElevenLabs call with the compiled SSML produces audible expression changes for `[whispering]`, `[excited]`, `[laughing]`, `[curious]` against the same prose.

### Out of scope

- No streaming. The compiler operates on whole chunks at TTS time.
- No re-streaming on directive changes. We re-call ElevenLabs on `voiceConfig` change.

---

## Phase 0b — Enricher agent (standalone)

**Goal**: prove the keystone agent works against arbitrary clean prose. Track B in essence, minus the file extractor in front.

### Deliverables

| File | Purpose |
|---|---|
| `services/relay/src/pipeline/agents/enricher.ts` | `enrich(input: EnricherInput): Promise<EnricherOutput>` |
| `services/relay/src/pipeline/agents/enricher.prompt.md` | The prompt template; versioned alongside code |
| `services/relay/src/pipeline/llm/vertex.ts` | Thin Vertex AI client (Gemini Pro + Flash) |
| `services/relay/src/pipeline/agents/enricher.test.ts` | Tests: prose preservation, directive density, character handling |

### Acceptance

- Given 10 hand-picked test paragraphs (varied tone, dialog, action), the Enricher returns valid `.nmd` with 100% prose preservation (diff with directives stripped == input).
- Average inline directive count: 0.3–1.0 per sentence.
- p95 latency under 4s per 500-word chunk.
- Cost per 500-word chunk under $0.002 (audited via Vertex telemetry).

### Failure modes handled

- LLM hallucinates new sentences → reject + retry once → if still bad, return input unchanged with `expressionDensity: 0`.
- LLM returns invalid `.nmd` syntax → caught by Phase 0a parser → reject + retry.
- Vertex quota exhausted → backoff + surface as `recoverable: true` error.

---

## Phase 0c — PDF ingestion + OCR + end-to-end Track B

**Goal**: upload any PDF, get a fully enriched story out the other side. Track B works end-to-end (minus parser handoff — that's 0h).

### Deliverables

| File | Purpose |
|---|---|
| `services/relay/src/pipeline/extractors/pdf.ts` | Text-first extraction with `pdf-parse`, OCR fallback |
| `services/relay/src/pipeline/extractors/ocr.ts` | Google Cloud Vision wrapper, batched per page |
| `services/relay/src/pipeline/extractors/normalize.ts` | Strip headers/footers, normalize whitespace |
| `services/relay/src/pipeline/orchestrator.ts` (skeleton) | FSM for Track B only: EXTRACTING → ENRICHING → COMPILING |
| `functions/src/triggers/onJobCreated.ts` | Storage trigger creating a job when a PDF is uploaded |

### Acceptance

- A 30-page scanned children's PDF → fully enriched `.nmd` in under 90s.
- A 200-page text PDF → fully enriched `.nmd` in under 4 minutes (parallel chunk enrichment).
- OCR cache hit on re-upload of identical file.
- Job lifecycle visible in Firestore: `PENDING → EXTRACTING → ENRICHING → COMPILING → DONE`.

---

## Phase 0d — Chat UI + Vertex AI Canvas pattern

**Goal**: working `/create` chat interface, modeled on `recall.ai/components/notes/NotetakerCanvasLayout.tsx`. Left = chat, right = live `.nmd` document. No agents yet — just chat + manual finalize.

### Deliverables

| File | Purpose |
|---|---|
| `apps/web/src/routes/Create.tsx` | The split-pane page |
| `apps/web/src/components/create/ChatPane.tsx` | Adapted from `GeneralChat.tsx` |
| `apps/web/src/components/create/DocumentPane.tsx` | Live `.nmd` view; syntax-highlighted; editable in Phase 1b |
| `apps/web/src/hooks/useGenerationChat.ts` | Manages chat thread + document state |
| `services/relay/src/pipeline/chat.ts` | WS endpoint for streaming Gemini Pro responses |
| `functions/src/api/createGenerationJob.ts` | HTTPS callable to spin up a job |

### Acceptance

- Chat streams Gemini responses token-by-token.
- The document pane updates as the conversation produces narrative content (initially: appends raw output, no structuring).
- Chat thread persists in Firestore (`generationJobs/{jobId}/messages`).
- "Finalize" button visible but disabled (no agents yet).
- Aesthetic matches recall.ai canvas pattern (dark glass, Playfair headings in document pane).

### Out of scope

- No Structurer yet. The document pane shows raw chat output. Track A users won't see structured chapters until 0e.
- No editing of the document pane. Read-only this phase.

---

## Phase 0e — Structurer + Validator + Orchestrator (Track A)

**Goal**: clicking "Finalize" on the chat triggers Structurer → Validator → Enricher and produces a clean `.nmd`. Track A is end-to-end.

### Deliverables

| File | Purpose |
|---|---|
| `services/relay/src/pipeline/agents/structurer.ts` | Chat thread → structured `.nmd` (no directives) |
| `services/relay/src/pipeline/agents/structurer.prompt.md` | Versioned prompt |
| `services/relay/src/pipeline/agents/validator.ts` | Sanity-check structured `.nmd` |
| `services/relay/src/pipeline/agents/validator.prompt.md` | Versioned prompt |
| `services/relay/src/pipeline/orchestrator.ts` (extended) | Full FSM with both tracks |
| `services/relay/src/pipeline/scratchpad.ts` | Firestore read/write helpers for the shared scratchpad |
| `apps/web/src/components/create/PipelineTimeline.tsx` | Live view of agent runs (similar to ParseEvents) |

### Acceptance

- Hit "Finalize" → see the document pane swap from raw text to clean structured `.nmd` within 30s for a 5,000-word chat.
- Validator decisions logged: approve/auto_fix/rerun visible in PipelineTimeline.
- Failed validations surface a creator-friendly message ("Chapter 3 looks a bit thin — regenerating…").
- All agent runs persisted in `agentRuns/`.

---

## Phase 0f — Retry mechanics & failure modes

**Goal**: deliberately break the pipeline; verify nothing slips through silently.

### Deliverables

| File | Purpose |
|---|---|
| `services/relay/src/pipeline/retry.ts` | Centralized retry policy (max 2 reruns, exponential backoff) |
| `services/relay/src/pipeline/budgetGuard.ts` | Per-user cost ceiling enforcement |
| `services/relay/src/pipeline/agents/__failure_fixtures__/` | Hand-crafted "bad" inputs that test each failure mode |
| `services/relay/src/pipeline/orchestrator.test.ts` | End-to-end FSM tests, including FAILED + NEEDS_REVIEW paths |

### Test scenarios (must all pass before moving on)

1. Structurer produces incoherent chapters → Validator rejects → rerun once → still bad → state: `NEEDS_REVIEW`. Creator sees "We had trouble structuring this — can you give us a bit more direction?"
2. Vertex AI returns 429 → backoff + retry → succeeds. Telemetry shows retry count.
3. OCR confidence below 0.7 on >30% of pages → job pauses → creator sees "This PDF was hard to read — want to upload a clearer version?"
4. Per-user budget exceeded mid-job → job marked FAILED with `recoverable: false`, friendly message surfaced.
5. Enricher produces prose drift → reject + retry once → if still drifts, return input unmodified (better no enrichment than wrong words).

---

## Phase 0g — Export pipeline (PDF + MD)

**Goal**: a finalized `.nmd` can be exported to `.md` and `.pdf`, both downloadable by the creator.

### Deliverables

| File | Purpose |
|---|---|
| `functions/src/api/exportStory.ts` | HTTPS callable: `exportStory({ jobId, format: 'md' | 'pdf' })` |
| `functions/src/export/mdExporter.ts` | Strip directives; emit clean Markdown |
| `functions/src/export/pdfExporter.ts` | Render `.nmd` → HTML → PDF via Puppeteer |
| `functions/src/export/templates/story.html` | Styled HTML template (Playfair + Lora, watermark) |
| `apps/web/src/components/create/ExportPanel.tsx` | Download buttons + share link |

### Acceptance

- A 5,000-word story exports to PDF in <8 seconds.
- The PDF renders correctly in Acrobat, iBooks, and Chrome PDF viewer.
- The Markdown export opens cleanly in Marked, Obsidian, and GitHub.
- Both artifacts are stored in `users/{uid}/generated/{jobId}.{md|pdf}` and cached — re-export is instant.

---

## Phase 0h — Hand-off to main parser

**Goal**: the `.nmd` from any track becomes a normal `Story` in the Library, ready for narration.

### Deliverables

| File | Purpose |
|---|---|
| `functions/src/triggers/onJobCompleted.ts` | Watch for `generationJobs.status === 'DONE'`, dispatch `parseStory` |
| `functions/src/parser/nmdSplitter.ts` | Split `.nmd` into prose + parallel `directives` map per chunk |
| `functions/src/parser/integration.ts` | Wire into existing 4-phase parser (`PIPELINES.md`) |
| `services/relay/src/tts/directiveOverlay.ts` | At TTS time, re-attach directives from `Chunk.directives` to chunk prose before SSML compilation |

### Acceptance

- A finished generation job appears in the Studio's "Drafts" rail (Phase 1b) or auto-shelves to Library (Phase 1a behavior).
- Opening the story in the Reader narrates it with all the layered expressions audible.
- `Story.sourceJobId` links back to the original `GenerationJob` for debugging.
- Existing imports (EPUB/TXT) still work — no regression.

---

## What follows Phase 0

Phase 1a (the original `ROADMAP.md`) begins immediately after 0h:
- Week 1: Foundations & hardcoded story narrating
- Week 2: The interruption loop
- Week 3: Real stories (now meaning *parsed* stories, not generated — the generation pipeline is already live)
- Week 4: Reader layout, scroll-to-seek, mobile, beta

The Phase 1a "Week 3 — Real stories" deliverables shrink considerably because Track B (and Track A) already work. Week 3 becomes about polish, multiple-format support, and the Library/Studio UI rather than building the parser from scratch.

---

## Risk register

| Risk | Mitigation |
|---|---|
| Gemini quality on Narrio Markdown is inconsistent | Phase 0b's strict prose-preservation guardrail. If still flaky after 100 test runs, fall back to Claude or GPT for Enricher only. |
| OCR cost explodes on giant PDFs | Page count cap (500 pages) before OCR; surface as friendly limit to creator. |
| Vertex AI region availability / latency | Pin to `us-central1` and measure; fall back to OpenAI if Vertex p95 > 6s sustained. |
| Prompt drift over time | Versioned `.prompt.md` files in git; eval fixtures run in CI per phase. |
| Pipeline cost runs away on free tier | `budgetGuard.ts` enforces per-user ceilings before each agent call; never silently overcharges. |

---

## Definition of done for Phase 0

A creator can:

1. Open `/create`, choose "Generate with AI", chat with Gemini until they have a story they like.
2. Click Finalize — within 60s the document pane shows clean structured `.nmd`.
3. Export as `.pdf` or `.md` — file downloads.
4. The story appears in the Library, fully narratable with expressions, just like an imported book.

OR

1. Open `/create`, choose "Import file", drop a scanned PDF.
2. Watch the PREPARING panel show extraction → enrichment → done.
3. The book appears in the Library, ready to read.

When both flows work for **three different test books each**, Phase 0 is done and Phase 1a begins.
