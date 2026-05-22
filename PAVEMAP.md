# Narrio PAVEMAP — Parallel Pipeline Build Plan

> **Purpose:** Define every pipeline, its files, its contracts, and its boundaries — so multiple agents can build in parallel without overlap, then integrate cleanly at the end.

---

## Build Strategy

```
ROUND 0  →  Shared contracts (single coordinator, sequential)
ROUND 1  →  All pipelines build in parallel against contracts + mocks
ROUND 2  →  Glue pipelines that depend on Round 1 (Story Factory, Orchestrator)
ROUND 3  →  Integration coordinator wires everything into central files
```

**Key rule:** No agent touches another agent's files. No agent edits "central files" (defined below). Mocks stand in for upstream/downstream until integration.

---

## ROUND 0 — Shared Contracts *(must exist before any parallel work)*

Single agent creates these. All other pipelines depend on them.

### Files to create
| File | Purpose |
|---|---|
| `packages/shared/src/types/story.ts` | `Story`, `StoryStatus`, `StoryProgress` |
| `packages/shared/src/types/module.ts` | `Module`, `ModuleStatus`, `ModuleBridges`, `ModuleAudio` |
| `packages/shared/src/types/session.ts` | `Session`, `SessionStatus` |
| `packages/shared/src/types/tts.ts` | `TtsRequest`, `TtsResponse`, `VoiceParams` |
| `packages/shared/src/types/realtime.ts` | `RealtimeToolDef`, `RealtimeEvent`, `PlaybackTool` |
| `packages/shared/src/types/coverArt.ts` | `CoverArtRequest`, `CoverArtResult` |
| `packages/shared/src/types/agentEvent.ts` | `AgentEvent` (progress/result/error/retry) |

### Outputs to commit
- Each file with fully-typed interfaces (no `any`)
- `packages/shared/src/index.ts` re-exports added
- `pnpm typecheck` passes across workspace
- No business logic yet — types only

**Done criteria:** Every Round-1 pipeline can `import` its required types from `@narrio/shared` without errors.

---

## ROUND 1 — Parallel Pipeline Build

Each pipeline below = one agent. Strict file ownership. Read-only access to shared contracts.

---

### 🟦 Pipeline 1 — Create Finishing (Phase 0f–0h)
**Owner:** `Agent-Create`
**Goal:** Make the existing Create pipeline production-grade (retry, budget, export).

#### Files owned (write/edit)
| File | New? | Purpose |
|---|---|---|
| `services/relay/src/pipeline/retry.ts` | ✨ new | Generic retry-with-backoff wrapper |
| `services/relay/src/pipeline/budget.ts` | ✨ new | Token + cost guard, throws `BudgetExceededError` |
| `services/relay/src/pipeline/export/markdownExport.ts` | ✨ new | NMD → Markdown string |
| `services/relay/src/pipeline/export/pdfExport.ts` | ✨ new | NMD → PDF Buffer (puppeteer or pdfkit) |
| `services/relay/src/pipeline/export/index.ts` | ✨ new | Re-exports |
| `services/relay/src/pipeline/agents/structurer.ts` | ✏️ edit | Wrap in retry + budget |
| `services/relay/src/pipeline/agents/validator.ts` | ✏️ edit | Wrap in retry + budget |
| `services/relay/src/pipeline/agents/enricher.ts` | ✏️ edit | Wrap in retry + budget |
| `services/relay/src/pipeline/orchestrator.ts` | ✏️ edit | Budget aggregation across agents |
| `functions/src/api/exportStory.ts` | ✨ new | HTTPS callable: `(jobId, format) → URL or blob` |
| `*.test.ts` alongside each file | ✨ new | Unit tests |

#### Read-only deps
- `@narrio/shared/types/story`, `@narrio/shared/types/agentEvent`
- `services/relay/src/pipeline/llm/vertex.ts`
- `services/relay/src/pipeline/agents/*` (only for orchestrator edits)

#### Contracts
- **Input:** existing Create pipeline (no contract changes)
- **Output (retry):** `retryWithBackoff<T>(fn, opts) → Promise<T>` — exported from `retry.ts`
- **Output (budget):** `BudgetGuard` class with `.charge(cost)` + `.assertWithinLimit()`
- **Output (export):** callable returns `{ url: string, mimeType: string, sizeBytes: number }`

#### Smoke test (isolation)
1. Mock LLM that fails 2x, succeeds 3rd → retry succeeds
2. Set budget to $0.01 → finalize throws `BudgetExceededError`
3. Call `exportStory(jobId, 'md')` → returns Markdown
4. Call `exportStory(jobId, 'pdf')` → returns PDF Buffer

---

### 🟦 Pipeline 2 — Import Pipeline (Phase 1)
**Owner:** `Agent-Import`
**Goal:** Track B end-to-end. File upload → finalized NMD.

#### Files owned
| File | New? | Purpose |
|---|---|---|
| `services/relay/src/pipeline/extractors/pdf.ts` | ✏️ edit | Polish text-layer extraction |
| `services/relay/src/pipeline/extractors/pdfParse.ts` | ✏️ edit | OCR fallback for image PDFs |
| `services/relay/src/pipeline/extractors/visionOcr.ts` | ✏️ edit | Vision OCR client |
| `services/relay/src/pipeline/extractors/pdfPageRenderer.ts` | ✏️ edit | Page → image for OCR |
| `services/relay/src/pipeline/extractors/epub.ts` | ✨ new | EPUB extractor |
| `services/relay/src/pipeline/extractors/txt.ts` | ✨ new | TXT extractor |
| `services/relay/src/pipeline/extractors/dispatch.ts` | ✨ new | MIME → extractor router |
| `functions/src/workers/runImportJob.ts` | ✏️ edit | Per-stage event emission + error capture |
| `functions/src/triggers/runImportTrigger.ts` | ✏️ edit | Wiring |
| `*.test.ts` per extractor | ✨ new | One happy-path test per format |

#### Read-only deps
- `@narrio/shared/nmd` (parser + types)
- Generation job schema

#### Contracts
- **Input:** Firestore trigger on `generationJobs/{id}` where `track: "import"` && `status: "PENDING"`
- **Output:** Job doc updated:
  - `status: "FINALIZED"`
  - `enrichedNmd: string` (canonical NMD)
  - `events` subcollection populated with per-stage progress

#### Smoke test
- Upload sample PDF (text-layer) → finalized
- Upload sample PDF (image-only / OCR) → finalized
- Upload sample EPUB → finalized
- Upload sample TXT → finalized

---

### 🟦 Pipeline 3 — Story Factory (Phase 2.1–2.2)
**Owner:** `Agent-Story`
**Goal:** Convert finalized job → Story doc + default cover.

#### Files owned
| File | New? | Purpose |
|---|---|---|
| `functions/src/factories/createStoryFromJob.ts` | ✨ new | Job → Story doc factory |
| `functions/src/factories/coverArt.ts` | ✨ new | Default gradient + initial cover gen |
| `functions/src/factories/extractTitleSynopsis.ts` | ✨ new | NMD frontmatter parsing |
| `functions/src/triggers/onJobFinalized.ts` | ✨ new | Firestore trigger |
| `*.test.ts` | ✨ new | Unit + integration tests |

#### Read-only deps
- `@narrio/shared/types/story`, `@narrio/shared/types/coverArt`
- `@narrio/shared/nmd` (parser)

#### Contracts
- **Input:** Firestore trigger on `generationJobs/{id}` where `status: "FINALIZED"` && `storyId` absent
- **Output:** `stories/{id}` doc created with:
  - `status: "MODULARIZING"`
  - `coverImageUrl: string`
  - `title, synopsis, tags, mood, ageRange` extracted from NMD
  - `finalNmd: string`
  - Job doc updated with `storyId` back-reference

#### Smoke test
- Manually flip a job to `FINALIZED` → trigger fires → `stories/{id}` doc exists with all required fields

---

### 🟦 Pipeline 4 — Modularizer (Phase 2.3)
**Owner:** `Agent-Modularizer`
**Goal:** Slice NMD into ~3-minute audio modules.

#### Files owned
| File | New? | Purpose |
|---|---|---|
| `services/relay/src/pipeline/modular/modularizer.ts` | ✨ new | Gemini-driven scene/beat slicer |
| `services/relay/src/pipeline/modular/types.ts` | ✨ new | Internal types |
| `services/relay/src/pipeline/modular/prompts.ts` | ✨ new | System + user prompts |
| `services/relay/src/pipeline/modular/index.ts` | ✨ new | Re-exports |
| `*.test.ts` | ✨ new | Unit tests with sample NMD |

#### Read-only deps
- `@narrio/shared/types/module`
- `@narrio/shared/nmd` (parser)
- `services/relay/src/pipeline/llm/vertex.ts`

#### Contracts
- **Input:** `{ nmd: string, storyId: string, targetDurationSec?: number }`
- **Output:** `Promise<ModuleSpec[]>` where each `ModuleSpec` has:
  - `order, name, summary, mood, characters[], startNmdIndex, endNmdIndex`
- Pure function — does **not** write to Firestore

#### Smoke test
- Feed 10k-word sample NMD → returns 5–10 module specs with sensible names + ranges
- Indices cover entire NMD with no gaps or overlaps

---

### 🟦 Pipeline 5 — Bridge Writer (Phase 2.4)
**Owner:** `Agent-Bridge`
**Goal:** Per-module intro recap + outro transition.

#### Files owned
| File | New? | Purpose |
|---|---|---|
| `services/relay/src/pipeline/modular/bridgeWriter.ts` | ✨ new | Gemini call for bridges |
| `services/relay/src/pipeline/modular/bridgePrompts.ts` | ✨ new | Prompt templates |
| `*.test.ts` | ✨ new | Unit tests |

#### Read-only deps
- `@narrio/shared/types/module`
- `services/relay/src/pipeline/llm/vertex.ts`

#### Contracts
- **Input:** `{ module: ModuleSpec, previousModuleSummaries: string[], storyContext: string }`
- **Output:** `Promise<{ intro: string, outro: string }>`
- Pure function — does **not** write to Firestore

#### Smoke test
- Module 3 with summaries of 1+2 → returns recap-style intro + transition outro
- Intro doesn't repeat module body verbatim

---

### 🟦 Pipeline 6 — TTS Formatter (Phase 2.5)
**Owner:** `Agent-TTSFormat`
**Goal:** NMD body + bridges → SSML script.

#### Files owned
| File | New? | Purpose |
|---|---|---|
| `services/relay/src/pipeline/tts/ssmlFormatter.ts` | ✨ new | NMD → SSML compiler |
| `services/relay/src/pipeline/tts/directiveMap.ts` | ✨ new | NMD `<voice>` `<pause>` → SSML mappings |
| `services/relay/src/pipeline/tts/index.ts` | ✨ new | Re-exports |
| `*.test.ts` | ✨ new | Unit tests |

#### Read-only deps
- `@narrio/shared/nmd` (parser)
- `@narrio/shared/types/module`

#### Contracts
- **Input:** `{ moduleNmd: string, bridges: ModuleBridges, defaultVoice?: string }`
- **Output:** `string` (valid SSML, root `<speak>` element)
- Pure function

#### Smoke test
- NMD with inline `<voice>` and `<pause>` directives → produces valid SSML that passes a schema check

---

### 🟦 Pipeline 7 — TTS Renderer (Phase 2.6)
**Owner:** `Agent-TTSRender`
**Goal:** SSML + voice params → audio file in Storage.

#### Files owned
| File | New? | Purpose |
|---|---|---|
| `services/relay/src/pipeline/tts/ttsClient.ts` | ✨ new | Provider-agnostic interface |
| `services/relay/src/pipeline/tts/geminiTts.ts` | ✨ new | Gemini speech implementation |
| `functions/src/workers/renderModuleAudio.ts` | ✨ new | Worker that calls TTS + uploads |
| `*.test.ts` | ✨ new | Unit + integration tests |

#### Read-only deps
- `@narrio/shared/types/tts`
- `firebase-admin/storage`

#### Contracts
- **Input:** `{ ssml: string, voice: VoiceParams, storyId: string, moduleId: string }`
- **Output:** `Promise<{ audioUrl: string, durationSec: number, hash: string, wordTimings?: WordTiming[] }>`
- Side effect: uploads MP3 to `audio/{storyId}/{moduleId}.mp3`

#### Smoke test
- Send sample SSML → audio file lands at expected Storage path
- Returned URL is publicly readable (signed) and plays

---

### 🟦 Pipeline 8 — Journey/Card Orchestrator (Phase 2.7–2.9)
**Owner:** `Agent-Orchestrator`
**Goal:** Chain 4 → 5 → 6 → 7 with sliding-window N=3.
**⚠️ Depends on Pipelines 4, 5, 6, 7 — Round 2 only.**

#### Files owned
| File | New? | Purpose |
|---|---|---|
| `functions/src/orchestrators/journeyCardPipeline.ts` | ✨ new | Main orchestrator |
| `functions/src/orchestrators/slidingWindow.ts` | ✨ new | N=3 render queue logic |
| `functions/src/triggers/onStoryModularizing.ts` | ✨ new | Trigger entry point |
| `functions/src/triggers/onModuleProgressEvent.ts` | ✨ new | Listener for playback progress |
| `*.test.ts` | ✨ new | Orchestrator integration tests |

#### Read-only deps
- All Pipeline 4 / 5 / 6 / 7 exports
- `@narrio/shared/types/story`, `@narrio/shared/types/module`

#### Contracts
- **Input:** Firestore trigger on `stories/{id}` where `status: "MODULARIZING"`
- **Output:** 
  - `stories/{id}/modules/*` subcollection populated (all modules created)
  - First 3 modules have `audioUrl` (rendered)
  - Story flips to `status: "READY"`
- **Secondary trigger:** playback progress event → renders next module if needed

#### Smoke test
- Seed `stories/{id}` with `status: "MODULARIZING"` + sample finalNmd
- Wait for completion
- Verify: ≥5 module docs, first 3 have audioUrl, story.status = "READY"

---

### 🟩 Pipeline 9 — Library UI (Phase 3)
**Owner:** `Agent-LibraryUI`
**Goal:** Netflix-style Library page.
**Status (2026-05-21):** Implemented in `apps/web` with live Firestore subscription, mock fallback, rows/cards/empty state, new-card glow, and component smoke tests.

#### Files owned
| File | New? | Purpose |
|---|---|---|
| `apps/web/src/routes/Library.tsx` | ✨ new | Main route |
| `apps/web/src/routes/library.css` | ✨ new | Styles |
| `apps/web/src/components/library/StoryCard.tsx` | ✨ new | Card component |
| `apps/web/src/components/library/StoryRow.tsx` | ✨ new | Horizontal row carousel |
| `apps/web/src/components/library/EmptyState.tsx` | ✨ new | First-time empty CTA |
| `apps/web/src/components/library/NewCardGlow.tsx` | ✨ new | Glow animation overlay |
| `apps/web/src/hooks/useLibrary.ts` | ✨ new | Live subscription hook |
| `apps/web/src/services/libraryApi.ts` | ✨ new | Firestore query wrappers |
| `*.test.tsx` | ✨ new | Component tests |

#### Read-only deps
- `@narrio/shared/types/story`
- Firebase client setup (existing)

#### Contracts
- **Input:** User auth + Firestore `stories` collection subscription
- **Output:** Visual page at `/library` with rows + cards
- **Mock during build:** stub `useLibrary` with hardcoded `Story[]` array

#### Smoke test
- With mocked stories (3+ docs), Library renders rows
- Click card → navigates to `/stories/:id` (route handled by Pipeline 10)
- New story added → card animates in with glow

---

### 🟩 Pipeline 10 — Journey UI (Phase 4)
**Owner:** `Agent-JourneyUI`
**Goal:** Story detail page with modules timeline.

#### Files owned
| File | New? | Purpose |
|---|---|---|
| `apps/web/src/routes/Story.tsx` | ✨ new | `/stories/:id` route |
| `apps/web/src/routes/story.css` | ✨ new | Styles |
| `apps/web/src/components/journey/Timeline.tsx` | ✨ new | Horizontal module scroll |
| `apps/web/src/components/journey/ModuleCard.tsx` | ✨ new | Module preview card |
| `apps/web/src/components/journey/StoryHeader.tsx` | ✨ new | Cover + title + play CTA |
| `apps/web/src/hooks/useStory.ts` | ✨ new | Story + modules subscription |
| `*.test.tsx` | ✨ new | Component tests |

#### Read-only deps
- `@narrio/shared/types/story`, `@narrio/shared/types/module`

#### Contracts
- **Input:** Route param `storyId`, subscribes to `stories/{id}` + modules
- **Output:** Visual page with timeline
- **Mock during build:** stub `useStory` with hardcoded `Story + Module[]`

#### Smoke test
- With seeded data, page renders timeline of modules
- Click module → navigates to `/stories/:id/modules/:moduleId`
- Module status badges render (PENDING/RENDERING/READY/STALE)

---

### 🟩 Pipeline 11 — Module Playback (Phase 5)
**Owner:** `Agent-Playback`
**Goal:** 75/25 playback view with realtime AI + two-agent illusion.

#### Files owned
| File | New? | Purpose |
|---|---|---|
| `apps/web/src/routes/Module.tsx` | ✨ new | `/stories/:id/modules/:moduleId` route |
| `apps/web/src/routes/module.css` | ✨ new | 75/25 layout |
| `apps/web/src/components/playback/RealtimeOrb.tsx` | ✨ new | Animated orb |
| `apps/web/src/components/playback/Transcription.tsx` | ✨ new | Scrollable sync'd text |
| `apps/web/src/components/playback/PlayerControls.tsx` | ✨ new | Play/pause/scrub |
| `apps/web/src/components/playback/ChatRail.tsx` | ✨ new | 25% right rail |
| `apps/web/src/components/playback/VoiceModulation.tsx` | ✨ new | Voice/pace/style controls |
| `apps/web/src/hooks/useModulePlayback.ts` | ✨ new | Playback state machine |
| `apps/web/src/services/realtimePlayback.ts` | ✨ new | GA Realtime session wrapper |
| `services/relay/src/realtime/playbackTools.ts` | ✨ new | Tool definitions |
| `services/relay/src/realtime/index.ts` | ✨ new | Re-exports |
| `functions/src/api/realtimePlaybackSession.ts` | ✨ new | Issues session tokens |
| `*.test.tsx` / `*.test.ts` | ✨ new | Component + tool tests |

#### Read-only deps
- `@narrio/shared/types/realtime`, `@narrio/shared/types/module`
- Existing realtime infrastructure (referenced, not modified)

#### Contracts
- **Input:** Route params, audio URL, module data
- **Output:** Working playback view with realtime session
- **Realtime tools to implement (per Phase 5.4):**
  - `pause_narration`, `resume_narration`, `seek_to`
  - `next_module`, `previous_module`
  - `inject_aside`, `rewrite_module_body`, `regenerate_tts`
  - `regenerate_paragraph`, `answer_inline`

#### Smoke test
- Open module → audio plays from URL
- Transcription scrolls in sync
- Orb pulses through idle/listening/thinking/speaking states
- Mock interrupt → narration pauses → mock realtime response → narration resumes
- Each realtime tool callable returns expected stubbed response

---

## ROUND 2 — Glue Pipelines

These depend on Round 1 completion:

- **Pipeline 3 (Story Factory)** — could run in Round 1 since contracts are isolated, but verification needs Pipeline 2 to actually produce FINALIZED jobs from imports
- **Pipeline 8 (Orchestrator)** — depends on Pipelines 4, 5, 6, 7 being callable

In practice: build Pipeline 3 in Round 1 against mocked job docs, build Pipeline 8 in Round 2 against the real Pipelines 4–7.

---

## ROUND 3 — Integration *(single coordinator)*

After every pipeline passes its isolated smoke test, the coordinator:

1. **Adds new function exports** to `functions/src/index.ts` (additive)
2. **Adds new routes** to `apps/web/src/App.tsx`:
   - `/library` → Library
   - `/stories/:storyId` → Story (Journey UI)
   - `/stories/:storyId/modules/:moduleId` → Module (Playback)
3. **Updates Firestore rules** in `infra/firestore.rules`:
   - `stories/{storyId}` — owner read/write
   - `stories/{storyId}/modules/{moduleId}` — owner read, server-only write
4. **Updates Firestore indexes** in `infra/firestore.indexes.json`:
   - stories by uid + lastPlayedAt desc
   - stories by uid + createdAt desc
   - stories by uid + status
5. **Updates `firebase.json`** if storage rules / runtime change
6. **Deploys end-to-end** and runs integration smoke test

### Integration smoke test
1. Upload a PDF → Pipeline 2 finalizes it
2. Pipeline 3 spawns Story doc
3. Pipeline 8 orchestrates Pipelines 4 → 5 → 6 → 7 in sliding window
4. Story flips to READY with 3 modules rendered + audio in Storage
5. Pipeline 9 displays new card in Library with glow animation
6. Click card → Pipeline 10 shows timeline
7. Click module → Pipeline 11 plays audio + live transcription + orb animations
8. Voice interrupt → realtime tools fire → narration adjusts seamlessly

---

## Central Files — **NO AGENT TOUCHES THESE UNTIL ROUND 3**

These are the integration surfaces. Modifications require coordination to avoid conflicts.

| File | Reason |
|---|---|
| `functions/src/index.ts` | Exports all callables + triggers (additive merge at integration) |
| `apps/web/src/App.tsx` | Route table (additive merge at integration) |
| `apps/web/src/main.tsx` | Root render |
| `packages/shared/src/index.ts` | Type re-exports (only Round 0 agent touches) |
| `services/relay/src/pipeline/index.ts` | Pipeline exports |
| `functions/build.mjs` | esbuild config (only edited for new external deps via central PR) |
| `firebase.json` | Deployment config |
| `infra/firestore.rules` | Security rules |
| `infra/firestore.indexes.json` | Query indexes |
| `infra/storage.rules` | Storage security |
| `functions/package.json` | Dependencies (central PR for additions) |
| `services/relay/package.json` | Dependencies (central PR for additions) |
| `apps/web/package.json` | Dependencies (central PR for additions) |

**If a Round-1 pipeline needs a new npm dep:** raise a one-line PR against the relevant package.json, get it merged, then continue. Do **not** edit deps on the same branch as the pipeline work.

---

## Per-Pipeline Quickstart Template

Each agent kicks off with:

```
1. Read PAVEMAP.md (this file) + ROADMAP.md (for product context)
2. Read your assigned Pipeline section above
3. Read shared contracts in packages/shared/src/types/*
4. Create files listed under "Files owned" — no others
5. Implement against contracts, with mocks for inputs/outputs you don't control
6. Run isolated smoke test
7. Commit on a branch named pipeline-<n>-<name>
8. Open a PR with smoke test results in description
```

---

## Conflict Avoidance Checklist

Before any Round-1 agent commits, verify:

- [ ] No files outside its "Files owned" list were modified
- [ ] No imports from other Round-1 pipelines (use mocks instead)
- [ ] Shared contracts imported only — not modified
- [ ] Tests pass in isolation (no integration deps)
- [ ] If new npm dep needed, raised separately and merged before this PR
- [ ] No edits to "Central Files" table above

---

## Dependency Graph

```
                    ROUND 0
                        │
        ┌───────────────┼───────────────┐
        ▼               ▼               ▼
    [Shared Story]  [Shared Module] [Shared TTS/RT]
        │               │               │
        └───────────────┴───────────────┘
                        │
                    ROUND 1 (parallel)
        ┌───────┬───────┬───────┬───────┬───────┬───────┬───────┐
        ▼       ▼       ▼       ▼       ▼       ▼       ▼       ▼
       [1]    [2]    [3]    [4]    [5]    [6]    [7]   [9,10,11]
        │      │      │      │      │      │      │       │
        │      │      └──────┼──────┼──────┼──────┼───┐   │
        │      │             │      │      │      │   │   │
        │      │             └──────┴──────┴──────┘   │   │
        │      │                       │              │   │
        │      └───────────────────────┤              │   │
        │                              ▼              │   │
        │                          ROUND 2: [8]       │   │
        │                              │              │   │
        └──────────────────────────────┴──────────────┴───┘
                                       │
                                   ROUND 3
                              (coordinator wires
                              into central files)
```

Legend: [1]=Create, [2]=Import, [3]=StoryFactory, [4]=Modularizer, [5]=Bridge, [6]=TTSFormat, [7]=TTSRender, [8]=Orchestrator, [9]=LibraryUI, [10]=JourneyUI, [11]=Playback

---

## Estimated Effort (rough)

| Pipeline | Complexity | Est. dev-days |
|---|---|---|
| 0 — Shared contracts | Low | 0.5 |
| 1 — Create finishing | Med | 1.5 |
| 2 — Import | Med | 2 |
| 3 — Story Factory | Low | 1 |
| 4 — Modularizer | Med | 1.5 |
| 5 — Bridge Writer | Low | 1 |
| 6 — TTS Formatter | Low | 1 |
| 7 — TTS Renderer | Med | 1.5 |
| 8 — Orchestrator | High | 2.5 |
| 9 — Library UI | Med | 2 |
| 10 — Journey UI | Med | 2 |
| 11 — Module Playback | High | 4 |
| Integration (Round 3) | Med | 1.5 |

Serial total: ~22 days · Parallel with 6 agents: ~6 days · With 11 agents: ~5 days (bottleneck = Pipeline 11)

---

## Next Action

Round 0 agent: create the seven contract files in `packages/shared/src/types/*` with finalized interfaces. Commit. Then unblock all Round 1 agents.
