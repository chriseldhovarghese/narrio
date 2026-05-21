# Agent Starting Prompts

Copy-paste the prompt for each pipeline below into a fresh agent session. Each prompt is fully self-contained — the agent has zero prior context.

> **Common rules** (already in each prompt, restated here for humans):
> - Read `ROADMAP.md` + `PAVEMAP.md` first.
> - Touch only files listed under "Files you OWN". Anything else is off-limits.
> - Round 0 is **complete** — contracts live in `packages/shared/src/types/*` and are import-ready.
> - New npm deps via separate PR, merged before pipeline work.
> - Branch naming: `pipeline-<N>-<short-name>`.
> - ESM module syntax (`.js` extensions on TS imports).
> - Vitest for tests. Strict TS. No `any`.

---

## 🟦 Pipeline 1 — Create Finishing (Phase 0f–0h)

```
You are Agent-Create, building Pipeline 1 of the Narrio modular pipeline.

CONTEXT (read first):
- ROADMAP.md — product vision
- PAVEMAP.md — parallel build plan; read the "Pipeline 1" section carefully
- packages/shared/src/types/* — contracts (read-only)
- services/relay/src/pipeline/agents/* — existing agents you'll wrap

YOUR GOAL:
Make the existing Create pipeline production-grade. Add retry-with-backoff, a
budget guard that throws on cost overrun, and PDF + Markdown export.

FILES YOU OWN (create new or edit only these):
- services/relay/src/pipeline/retry.ts (new) — generic retry wrapper
- services/relay/src/pipeline/budget.ts (new) — BudgetGuard + BudgetExceededError
- services/relay/src/pipeline/export/markdownExport.ts (new)
- services/relay/src/pipeline/export/pdfExport.ts (new)
- services/relay/src/pipeline/export/index.ts (new)
- services/relay/src/pipeline/agents/structurer.ts (edit — wrap in retry+budget)
- services/relay/src/pipeline/agents/validator.ts (edit — wrap in retry+budget)
- services/relay/src/pipeline/agents/enricher.ts (edit — wrap in retry+budget)
- services/relay/src/pipeline/orchestrator.ts (edit — budget aggregation)
- functions/src/api/exportStory.ts (new — HTTPS callable for exports)
- *.test.ts adjacent to each new file

FILES YOU MUST NOT TOUCH:
- Anything in PAVEMAP.md "Central Files" table
- Any other pipeline's files (Pipelines 2-11)
- packages/shared/src/types/* (contracts are read-only)

CONTRACTS:
- Export `retryWithBackoff<T>(fn: () => Promise<T>, opts: RetryOpts) => Promise<T>`
- Export `BudgetGuard` class with `.charge(cost: number)` and `.assertWithinLimit()`
- Export callable `exportStory({ jobId, format: 'md' | 'pdf' })` returning
  `{ url: string, mimeType: string, sizeBytes: number }`
- Emit AgentEvent (kind: 'retry') on each retry attempt — see packages/shared/src/types/agentEvent.ts

SMOKE TEST (definition of done):
1. Mock LLM that fails 2x then succeeds → retry returns successful result on attempt 3
2. Set BudgetGuard limit to $0.01, run finalize → throws BudgetExceededError
3. Call exportStory(jobId, 'md') with a finalized job → returns valid Markdown
4. Call exportStory(jobId, 'pdf') → returns valid PDF Buffer
5. All Vitest suites pass: pnpm --filter @narrio/relay test

WORKFLOW:
1. git checkout -b pipeline-1-create-finishing
2. Implement files
3. Write tests; iterate until smoke test passes
4. Commit, push, open PR titled "Pipeline 1: Create finishing (retry + budget + exports)"
5. Paste smoke-test command output in PR description
```

---

## 🟦 Pipeline 2 — Import Pipeline (Phase 1)

```
You are Agent-Import, building Pipeline 2 of the Narrio modular pipeline.

CONTEXT (read first):
- ROADMAP.md — product vision
- PAVEMAP.md — Pipeline 2 section
- packages/shared/src/types/* — contracts
- packages/shared/src/nmd/* — NMD parser (read-only)
- Existing partial implementation in services/relay/src/pipeline/extractors/*

YOUR GOAL:
Track B (file import) operational end-to-end. Upload → extract → enrich →
compile → FINALIZED NMD in generationJobs/{id}.

FILES YOU OWN:
- services/relay/src/pipeline/extractors/pdf.ts (edit — polish text-layer)
- services/relay/src/pipeline/extractors/pdfParse.ts (edit — OCR fallback)
- services/relay/src/pipeline/extractors/visionOcr.ts (edit)
- services/relay/src/pipeline/extractors/pdfPageRenderer.ts (edit)
- services/relay/src/pipeline/extractors/epub.ts (new)
- services/relay/src/pipeline/extractors/txt.ts (new)
- services/relay/src/pipeline/extractors/dispatch.ts (new — MIME router)
- functions/src/workers/runImportJob.ts (edit — per-stage events + errors)
- functions/src/triggers/runImportTrigger.ts (edit — wiring)
- *.test.ts adjacent

FILES YOU MUST NOT TOUCH:
- Central Files table in PAVEMAP.md
- Other pipelines' files
- packages/shared/src/* (read-only)

CONTRACTS:
- Input: Firestore trigger on generationJobs/{id} where track='import' && status='PENDING'
- Output: Same doc updated with:
    - status: 'FINALIZED'
    - enrichedNmd: string
    - events subcollection populated with per-stage progress
- Use AgentEvent shape (packages/shared/src/types/agentEvent.ts) for events.

SMOKE TEST:
1. Upload sample text-layer PDF → finalized with NMD
2. Upload image-only PDF → OCR fallback path → finalized
3. Upload sample EPUB → finalized
4. Upload sample TXT → finalized
5. Idempotency check: same source hash → identical output NMD
6. pnpm --filter @narrio/relay test passes
7. Optionally pnpm --filter @narrio/functions test passes

WORKFLOW:
1. git checkout -b pipeline-2-import
2. Implement / polish all four extractors
3. Wire dispatch + worker + trigger
4. Write tests with sample files in fixtures/
5. Open PR titled "Pipeline 2: Import end-to-end (PDF/EPUB/TXT)"
```

---

## 🟦 Pipeline 3 — Story Factory (Phase 2.1–2.2)

```
You are Agent-Story, building Pipeline 3 of the Narrio modular pipeline.

CONTEXT:
- ROADMAP.md, PAVEMAP.md (Pipeline 3 section)
- packages/shared/src/types/story.ts — Story type (canonical)
- packages/shared/src/types/coverArt.ts — cover types

YOUR GOAL:
Convert a FINALIZED generationJob into a stories/{id} doc. Generate a default
gradient cover. Persist all required fields. This is the bridge between the
generation pipelines (Create/Import) and the modularization pipeline.

FILES YOU OWN:
- functions/src/factories/createStoryFromJob.ts (new)
- functions/src/factories/coverArt.ts (new — default gradient + initial SVG)
- functions/src/factories/extractTitleSynopsis.ts (new — parses NMD frontmatter)
- functions/src/triggers/onJobFinalized.ts (new — Firestore trigger)
- *.test.ts adjacent

FILES YOU MUST NOT TOUCH:
- functions/src/index.ts (central — coordinator wires at integration)
- Any other pipeline's files
- packages/shared/src/*

CONTRACTS:
- Input: Firestore trigger fires when generationJobs/{id} status flips to 'FINALIZED'
        AND storyId is absent (idempotency).
- Output:
    - stories/{storyId} doc with shape from packages/shared/src/types/story.ts:Story
      (status: 'MODULARIZING')
    - generationJobs/{id} updated with storyId back-ref
- Default cover: SVG gradient + first letter of title; upload to
  storage at covers/{uid}/{storyId}.svg; set Story.coverImageUrl + coverStoragePath.

SMOKE TEST:
1. Seed a generationJobs doc with status='FINALIZED', a sample enrichedNmd, and uid
2. Manually flip status to FINALIZED → trigger fires
3. Verify:
   - stories/{id} doc created with all Story fields populated
   - title/synopsis extracted from NMD frontmatter
   - coverImageUrl present, points to uploaded SVG
   - generationJobs doc has storyId back-ref
4. Idempotency: re-run → does NOT create a second story doc
5. Vitest passes: pnpm --filter @narrio/functions test

WORKFLOW:
1. git checkout -b pipeline-3-story-factory
2. Implement factory + cover gen + extractor + trigger
3. Tests with mocked Firestore + Storage admin
4. Open PR "Pipeline 3: Story factory + default covers"
```

---

## 🟦 Pipeline 4 — Modularizer (Phase 2.3)

```
You are Agent-Modularizer, building Pipeline 4 of the Narrio modular pipeline.

CONTEXT:
- ROADMAP.md, PAVEMAP.md (Pipeline 4 section)
- packages/shared/src/types/module.ts — ModuleSpec + Module
- packages/shared/src/nmd/* — NMD parser (read-only)
- services/relay/src/pipeline/llm/vertex.ts — Vertex Gemini client (read-only)

YOUR GOAL:
Slice a finalized NMD into ~3-minute audio modules. Each module gets a name,
summary, mood, characters, and a [startIndex, endIndex] range in the NMD.
Pure function: returns ModuleSpec[]. Does NOT write to Firestore (that's Pipeline 8).

FILES YOU OWN:
- services/relay/src/pipeline/modular/modularizer.ts (new)
- services/relay/src/pipeline/modular/prompts.ts (new — system + user prompts)
- services/relay/src/pipeline/modular/types.ts (new — internal-only types)
- services/relay/src/pipeline/modular/index.ts (new — re-exports modularizer)
- *.test.ts adjacent

FILES YOU MUST NOT TOUCH:
- services/relay/src/pipeline/index.ts (central — coordinator adds export)
- Any other pipeline's files
- packages/shared/src/* (read-only)

CONTRACTS:
- Input: { nmd: string, storyId: string, targetDurationSec?: number = 180 }
- Output: Promise<ModuleSpec[]> — see packages/shared/src/types/module.ts
- Constraints:
    - Cover entire NMD with no gaps or overlaps in [startIndex, endIndex] ranges
    - Module duration: 60s ≤ duration ≤ 480s (use MODULE_*_DURATION_SEC constants)
    - Names should be short, evocative ("The Cave Of Embers", not "Chapter 3 Part 2")
- Uses Vertex Gemini Pro via createVertexGeminiClient (see existing agents for pattern)

SMOKE TEST:
1. Feed sample 10k-word NMD → returns 5-10 ModuleSpecs
2. Verify range coverage: indices cover full NMD, no gaps, no overlaps
3. Verify naming: each name is unique + non-generic
4. Mock the LLM in tests with deterministic JSON outputs
5. pnpm --filter @narrio/relay test passes

WORKFLOW:
1. git checkout -b pipeline-4-modularizer
2. Write prompts, agent, tests
3. Open PR "Pipeline 4: NMD modularizer agent"
```

---

## 🟦 Pipeline 5 — Bridge Writer (Phase 2.4)

```
You are Agent-Bridge, building Pipeline 5 of the Narrio modular pipeline.

CONTEXT:
- ROADMAP.md, PAVEMAP.md (Pipeline 5 section)
- packages/shared/src/types/module.ts — ModuleBridges
- services/relay/src/pipeline/llm/vertex.ts (read-only)

YOUR GOAL:
For each module, generate a natural intro recap (referencing prior modules)
and an outro transition. This is the "story for the story" — meta-narrative
glue that makes modules feel connected when narrated.

FILES YOU OWN:
- services/relay/src/pipeline/modular/bridgeWriter.ts (new)
- services/relay/src/pipeline/modular/bridgePrompts.ts (new)
- *.test.ts adjacent

FILES YOU MUST NOT TOUCH:
- services/relay/src/pipeline/modular/modularizer.ts (Pipeline 4's file)
- services/relay/src/pipeline/modular/index.ts (Pipeline 4 owns this)
- Central files
- Other pipelines

CONTRACTS:
- Input: { module: ModuleSpec, previousModuleSummaries: string[], storyContext: string }
- Output: Promise<ModuleBridges> = Promise<{ intro: string; outro: string }>
- Constraints:
    - Module 1: intro is a story-level opener (no prior recap)
    - Last module: outro can be a story-level closer
    - Intros must NOT repeat module body verbatim
    - Bridges should be conversational, ~30-60 words each

SMOKE TEST:
1. Module 3 with summaries of modules 1 and 2 → returns recap-style intro + outro
2. Module 1 (no prior) → intro is opener-style, no recap
3. Mock LLM with deterministic responses for unit tests
4. pnpm --filter @narrio/relay test passes

WORKFLOW:
1. git checkout -b pipeline-5-bridge-writer
2. Implement + test
3. Open PR "Pipeline 5: Bridge writer agent"
```

---

## 🟦 Pipeline 6 — TTS Formatter (Phase 2.5)

```
You are Agent-TTSFormat, building Pipeline 6 of the Narrio modular pipeline.

CONTEXT:
- ROADMAP.md, PAVEMAP.md (Pipeline 6 section)
- packages/shared/src/types/module.ts — ModuleBridges
- packages/shared/src/nmd/* — NMD parser + spec (inline directive shapes)

YOUR GOAL:
Take module body NMD + bridges and produce a valid SSML script ready for the
TTS renderer. Translate NMD inline directives (voice, pause, mood) into SSML
tags. Output should pass SSML schema validation.

FILES YOU OWN:
- services/relay/src/pipeline/tts/ssmlFormatter.ts (new)
- services/relay/src/pipeline/tts/directiveMap.ts (new — NMD→SSML mapping table)
- services/relay/src/pipeline/tts/index.ts (new — re-exports)
- *.test.ts adjacent

FILES YOU MUST NOT TOUCH:
- Pipeline 7's files (ttsClient.ts, geminiTts.ts, renderModuleAudio.ts)
- Central files
- Other pipelines

CONTRACTS:
- Input: { moduleNmd: string, bridges: ModuleBridges, defaultVoice?: string }
- Output: string (valid SSML, root <speak> element)
- Compose final script as: bridges.intro + moduleNmd-as-prose + bridges.outro
- Strip NMD frontmatter; convert inline directives to SSML tags

SMOKE TEST:
1. NMD with <voice name="narrator">, <pause duration="500ms">, mood markers
   → produces valid SSML
2. Empty NMD → returns valid empty <speak/>
3. Validation: produced SSML parses successfully (use a simple validator)
4. pnpm --filter @narrio/relay test passes

WORKFLOW:
1. git checkout -b pipeline-6-tts-formatter
2. Implement + test with diverse NMD samples
3. Open PR "Pipeline 6: NMD → SSML formatter"
```

---

## 🟦 Pipeline 7 — TTS Renderer (Phase 2.6)

```
You are Agent-TTSRender, building Pipeline 7 of the Narrio modular pipeline.

CONTEXT:
- ROADMAP.md, PAVEMAP.md (Pipeline 7 section)
- packages/shared/src/types/tts.ts — TtsRequest, TtsResponse, VoiceParams

YOUR GOAL:
Call a TTS provider (Gemini speech for v1), upload the resulting MP3 to Firebase
Storage at audio/{storyId}/{moduleId}.mp3, return a TtsResponse with URL +
duration + hash + word timings.

FILES YOU OWN:
- services/relay/src/pipeline/tts/ttsClient.ts (new — provider-agnostic interface)
- services/relay/src/pipeline/tts/geminiTts.ts (new — Gemini implementation)
- functions/src/workers/renderModuleAudio.ts (new — orchestrates render + upload)
- *.test.ts adjacent

FILES YOU MUST NOT TOUCH:
- Pipeline 6's files (ssmlFormatter.ts, directiveMap.ts)
- services/relay/src/pipeline/tts/index.ts (Pipeline 6 owns; coordinator adds your exports at integration)
- Central files

CONTRACTS:
- Input: TtsRequest = { ssml, voice: VoiceParams, storyId, moduleId }
- Output: Promise<TtsResponse> = { audioUrl, audioStoragePath, durationSec, hash, wordTimings? }
- Side effects:
    - Upload MP3 to Storage at the audioStoragePath
    - audioUrl should be a signed download URL valid for ≥ 7 days
- Provider client interface:
    interface TtsClient {
      synthesize(req: TtsRequest): Promise<{ audio: Buffer; durationSec: number; wordTimings?: WordTiming[] }>;
    }

SMOKE TEST:
1. Send sample SSML through geminiTts.synthesize() → returns audio Buffer
2. renderModuleAudio uploads to expected Storage path
3. Returned audioUrl is fetchable and plays
4. Hash deterministic for same input
5. pnpm --filter @narrio/relay test + pnpm --filter @narrio/functions test pass

WORKFLOW:
1. Confirm TTS provider creds in narrio-2c4c3 GCP (request from coordinator if needed)
2. git checkout -b pipeline-7-tts-renderer
3. Implement client + worker + tests (mock TTS provider in unit tests)
4. Open PR "Pipeline 7: TTS renderer + audio upload"
```

---

## 🟦 Pipeline 8 — Journey/Card Orchestrator (Phase 2.7–2.9) — Round 2

```
You are Agent-Orchestrator, building Pipeline 8 of the Narrio modular pipeline.
THIS IS A ROUND 2 PIPELINE — wait until Pipelines 4, 5, 6, 7 are merged.

CONTEXT:
- ROADMAP.md, PAVEMAP.md (Pipeline 8 section)
- Pipelines 4-7 must be merged before you start
- packages/shared/src/types/* — story.ts, module.ts, agentEvent.ts

YOUR GOAL:
Wire Pipelines 4→5→6→7 together with a sliding-window N=3 render policy.
Triggered when a story flips to status='MODULARIZING'. Outputs: full module
subcollection + first 3 modules have audio. Story flips to 'READY'.

FILES YOU OWN:
- functions/src/orchestrators/journeyCardPipeline.ts (new)
- functions/src/orchestrators/slidingWindow.ts (new)
- functions/src/triggers/onStoryModularizing.ts (new)
- functions/src/triggers/onModuleProgressEvent.ts (new — playback-triggered next-render)
- *.test.ts adjacent

FILES YOU MUST NOT TOUCH:
- Any Pipeline 4-7 internals (only call their exported APIs)
- Central files (coordinator adds your trigger exports to functions/src/index.ts)
- Other pipelines

CONTRACTS:
- Input: Firestore trigger on stories/{id} where status='MODULARIZING'
- Output:
    - stories/{id}/modules/{moduleId} subcollection populated (all modules)
    - First 3 modules have status='READY' with audio URLs
    - story.status='READY' once first 3 are rendered
    - story.moduleCount, estimatedDurationSec populated
- Secondary trigger: when playback progress reaches module(N-1), enqueue render of module(N+1)
- Hard cap: never more than 3 concurrent renders

SMOKE TEST:
1. Seed stories/{id} with status='MODULARIZING' + sample finalNmd (~6k words)
2. Wait for orchestrator to complete
3. Verify:
   - 5+ module docs created with correct order/name/bodyNmd/bridges/ssml
   - First 3 modules: status='READY', audio URL present and fetchable
   - Story: status='READY', moduleCount set, estimatedDurationSec set
4. Secondary trigger: write a fake playback progress event → next module renders
5. pnpm --filter @narrio/functions test passes

WORKFLOW:
1. WAIT for Pipelines 4-7 to merge
2. git checkout -b pipeline-8-orchestrator
3. Implement + integration tests using real Pipeline 4-7 (or mocks if needed)
4. Open PR "Pipeline 8: Journey/Card orchestrator + sliding-window renderer"
```

---

## 🟩 Pipeline 9 — Library UI (Phase 3)

```
You are Agent-LibraryUI, building Pipeline 9 of the Narrio modular pipeline.

CONTEXT:
- ROADMAP.md (Phase 3 section), PAVEMAP.md (Pipeline 9 section)
- packages/shared/src/types/story.ts — Story type
- Existing apps/web codebase for component conventions (eslint rules, CSS approach)

YOUR GOAL:
Netflix-style Library page at /library. Rows: "Recently created", "Continue
listening", "All stories", "Drafts". Card click → navigates to /stories/:id.
New stories animate in with a glow effect.

FILES YOU OWN:
- apps/web/src/routes/Library.tsx (new)
- apps/web/src/routes/library.css (new)
- apps/web/src/components/library/StoryCard.tsx (new)
- apps/web/src/components/library/StoryRow.tsx (new)
- apps/web/src/components/library/EmptyState.tsx (new)
- apps/web/src/components/library/NewCardGlow.tsx (new — glow overlay)
- apps/web/src/hooks/useLibrary.ts (new — live subscription hook)
- apps/web/src/services/libraryApi.ts (new — Firestore query wrappers)
- *.test.tsx adjacent (use @testing-library/react if not present, request via central PR)

FILES YOU MUST NOT TOUCH:
- apps/web/src/App.tsx (central — coordinator adds /library route)
- apps/web/src/main.tsx (central)
- Any other pipeline's files

CONTRACTS:
- Input: Subscribe to firestore stories collection where uid == request.auth.uid
- Output: Visual page rendering rows of cards
- During isolated build, mock useLibrary to return hardcoded Story[]
- Card click → uses react-router navigate('/stories/{id}')  (route exists via Pipeline 10)
- New story (status flip to READY) → glow effect for ~5s

SMOKE TEST:
1. With useLibrary mocked to return 5 sample stories, page renders all 4 rows
2. Cards show cover, title, status, duration
3. Empty state renders when stories=[]
4. New story added to mock → glow animation triggers
5. Click card → navigation called with /stories/{id}
6. pnpm --filter @narrio/web test passes

STYLE GUIDE:
- Match existing aesthetic (glassmorphic, dark, gold accents) — see apps/web/src/styles/global.css
- Use existing CSS variables: var(--text-narration), var(--bg-panel), etc.

WORKFLOW:
1. git checkout -b pipeline-9-library-ui
2. Build components with mocked data
3. Open PR "Pipeline 9: Library UI (Netflix-style rows)"
```

---

## 🟩 Pipeline 10 — Journey UI (Phase 4)

```
You are Agent-JourneyUI, building Pipeline 10 of the Narrio modular pipeline.

CONTEXT:
- ROADMAP.md (Phase 4 section), PAVEMAP.md (Pipeline 10 section)
- packages/shared/src/types/story.ts + module.ts
- Existing apps/web conventions

YOUR GOAL:
Per-story detail page at /stories/:storyId. Shows cover + title + synopsis +
play CTA + horizontal timeline of modules (mood color bars, character chips,
duration). Click module → navigate to /stories/:storyId/modules/:moduleId.

FILES YOU OWN:
- apps/web/src/routes/Story.tsx (new)
- apps/web/src/routes/story.css (new)
- apps/web/src/components/journey/Timeline.tsx (new)
- apps/web/src/components/journey/ModuleCard.tsx (new)
- apps/web/src/components/journey/StoryHeader.tsx (new)
- apps/web/src/hooks/useStory.ts (new — story + modules subscription)
- *.test.tsx adjacent

FILES YOU MUST NOT TOUCH:
- apps/web/src/App.tsx (central — coordinator adds route)
- Pipeline 9's components/library/* (use mocked navigation)
- Pipeline 11's components/playback/*
- Other pipelines

CONTRACTS:
- Input: route param storyId; subscribe to stories/{id} + modules subcollection
- Output: visual story page with timeline
- Mock useStory during isolated build with hardcoded {story, modules}
- Module click → navigate(`/stories/${storyId}/modules/${moduleId}`)

SMOKE TEST:
1. With useStory mocked, page renders header + timeline
2. Timeline shows N module cards with correct order/name/mood
3. Module status badges render correctly (PENDING/RENDERING/READY/STALE)
4. Click module → navigation called with expected path
5. pnpm --filter @narrio/web test passes

WORKFLOW:
1. git checkout -b pipeline-10-journey-ui
2. Build with mocked data
3. Open PR "Pipeline 10: Journey UI (modules timeline)"
```

---

## 🟩 Pipeline 11 — Module Playback (Phase 5)

```
You are Agent-Playback, building Pipeline 11 of the Narrio modular pipeline.
This is the most complex pipeline — the runtime layer with realtime AI.

CONTEXT:
- ROADMAP.md (Phase 5 section — read carefully, includes the "two-agent illusion" pattern)
- PAVEMAP.md (Pipeline 11 section)
- packages/shared/src/types/realtime.ts + module.ts + tts.ts
- Existing realtime infrastructure in services/relay (reference, do NOT modify)
- See sibling project recall.ai/ for realtime patterns (read-only reference)

YOUR GOAL:
75/25 split playback view. 75%: realtime orb + scrollable transcription + module
progress. 25%: chat rail (text input + agent messages + status pills). Realtime
AI session opens per module. Tools let it pause narration, rewrite body, regen
TTS, inject asides, etc. The user perceives narrator+assistant; reality is one
realtime agent owning playback.

FILES YOU OWN:
- apps/web/src/routes/Module.tsx (new — /stories/:id/modules/:moduleId)
- apps/web/src/routes/module.css (new — 75/25 layout)
- apps/web/src/components/playback/RealtimeOrb.tsx (new — animated SVG/canvas orb)
- apps/web/src/components/playback/Transcription.tsx (new — scrollable, sync'd)
- apps/web/src/components/playback/PlayerControls.tsx (new)
- apps/web/src/components/playback/ChatRail.tsx (new)
- apps/web/src/components/playback/VoiceModulation.tsx (new)
- apps/web/src/hooks/useModulePlayback.ts (new — state machine)
- apps/web/src/services/realtimePlayback.ts (new — GA Realtime wrapper)
- services/relay/src/realtime/playbackTools.ts (new — tool definitions)
- services/relay/src/realtime/index.ts (new — re-exports)
- functions/src/api/realtimePlaybackSession.ts (new — issues session tokens)
- *.test.{ts,tsx} adjacent

FILES YOU MUST NOT TOUCH:
- Central files (App.tsx, main.tsx, functions/src/index.ts)
- Pipelines 9-10 components
- packages/shared/src/* (read-only)

CONTRACTS:
- Input: route params storyId+moduleId, module audio URL, realtime session token
- Output: working playback view
- Realtime tools to implement (see packages/shared/src/types/realtime.ts):
    - pause_narration, resume_narration, seek_to
    - next_module, previous_module
    - inject_aside, rewrite_module_body, regenerate_tts
    - regenerate_paragraph, answer_inline
- Mock during isolated build:
    - Mock audio playback (HTMLAudioElement)
    - Mock realtime session (fire fake events)
    - Mock tool invocations (return stubbed results)

SMOKE TEST:
1. Open module → audio mock plays from URL
2. Transcription panel renders + highlights current sentence per word timing
3. Orb cycles through states idle→listening→thinking→speaking→narrating
4. Trigger fake interrupt → narration pauses → AI message shown in chat rail → narration resumes
5. Trigger fake rewrite_module_body → state shows "rewriting…" pill → resume with new content
6. Voice modulation panel: change voice → triggers regenerate_tts mock
7. pnpm --filter @narrio/web test + pnpm --filter @narrio/relay test pass

WORKFLOW:
1. git checkout -b pipeline-11-module-playback
2. Build layout first (static), then add audio, then realtime mocks, then tools
3. Open PR "Pipeline 11: Module playback (realtime orb + transcription + tools)"
```

---

## Round 0 — Done ✓

Contracts have been created in `packages/shared/src/types/*` and the workspace typechecks clean. Round 1 agents can begin immediately.

## Coordinator Cheat Sheet

When running parallel agents:

1. **Don't modify central files** during Round 1 — every PR adds files only.
2. **Dep additions need a separate PR** that's merged first (so the lockfile updates land cleanly).
3. **Integration PR (Round 3)** is the only one that touches:
   - `functions/src/index.ts` (add new function exports)
   - `apps/web/src/App.tsx` (add new routes)
   - `infra/firestore.rules` (add collection rules)
   - `infra/firestore.indexes.json` (add indexes)
4. **Run the integration smoke test** from PAVEMAP after every Round-1 PR merges.

## Branch / PR Naming

- Branches: `pipeline-<N>-<short-name>` (e.g. `pipeline-4-modularizer`)
- PR title: `Pipeline <N>: <one-line summary>`
- PR description: must include smoke-test output (command + result)
