# Codex Job 2 Handoff - 2026-05-22

This file documents what was achieved in this Codex session, where Narrio is on the ROADMAP/PAVEMAP progress bar, what changed in code, what was deployed, what was verified, and what remains.

## North Star Endstate

Narrio's intended endstate is:

1. A premium dark/glassmorphic app shell with a Netflix-style library/dashboard and a persistent chat/create surface.
2. A Concierge/front agent routes user intent into sub-pipelines:
   - Create: prompt/chat to finalized Narrio Markdown.
   - Import: uploaded file to finalized Narrio Markdown.
   - Research: web/search context into Create.
   - Modular/Journey: finalized NMD to story card, modules, bridges, SSML, and audio.
   - Playback: module player with realtime assistant tools.
3. Long books never break because finalized NMD is split into bounded modules, only the first playback window is rendered first, and later modules render lazily.
4. The eventual playback view is a 75/25 layout:
   - 75 percent: narration/player/orb/transcription.
   - 25 percent: assistant/chat rail.
   - One realtime agent creates the "narrator plus assistant" illusion by controlling playback, rewrites, and TTS regeneration.

## Progress Bar

This is based on PAVEMAP pipeline count and ROADMAP done criteria, not visual polish alone.

```text
PAVEMAP pipeline implementation:
[##########-] 10/11 substantially implemented, with Pipeline 11 now partial/v1

ROADMAP core loop, v1:
[################----] about 80%

Full north-star product:
[#########-----------] about 45%
```

### PAVEMAP Status

| Pipeline | Status | Notes |
|---|---:|---|
| Round 0 - Shared contracts | Done | Shared story/module/session/TTS/realtime/cover/agent types exist. |
| Pipeline 1 - Create finishing | Done | Retry, budget, exports were previously completed and committed. |
| Pipeline 2 - Import | Partial/working for PDF | Upload failures were fixed for the tested PDF path. EPUB/TXT/OCR broad smoke is not fully re-verified in this session. |
| Pipeline 3 - Story Factory | Done | Finalized/import jobs create `stories/{id}` docs and link `storyId` back to the job. |
| Pipeline 4 - Modularizer | Done with hardening | Long text is split into TTS-sized modules and oversized one-module outputs are rejected/fallback-split. |
| Pipeline 5 - Bridge Writer | Done with fallback | Bridge writer exists; orchestrator now falls back deterministically when LLM bridge validation fails. |
| Pipeline 6 - TTS Formatter | Done | NMD plus bridges compiles to SSML. ElevenLabs-oriented formatting is in the agent prompt/skill path. |
| Pipeline 7 - TTS Renderer | Done with ElevenLabs | ElevenLabs-only rendering is wired. No Gemini fallback by request. |
| Pipeline 8 - Journey/Card Orchestrator | Done with current hardening | Story modularization, module docs, SSML, sliding-window rendering, and READY status are wired. Sequential rendering was added to respect ElevenLabs concurrency limits. |
| Pipeline 9 - Library UI | Done | Live library reflects generated stories. Delete story exists. Mock data/fallback behavior was removed where it hid real failures. |
| Pipeline 10 - Journey UI | Partial | Story/player routes exist and the module route has a proper playback surface. Full Phase 4 timeline/map QA is still not complete. |
| Pipeline 11 - Module Playback/Reatime | Partial v1 | 75/25 module player, realtime orb, transcript surface, chat rail, local playback tools, and realtime session callable exist. Full live WebRTC/agent tool execution is still not complete. |

### ROADMAP Phase Status

| Phase | Status | Current Reality |
|---|---:|---|
| Phase 0 - Foundation | Mostly done | Core retry/budget/export foundation exists from earlier work. |
| Phase 1 - Import Pipeline | Partially done | PDF import path now reaches job done/story creation. Full format matrix still needs fresh smoke tests. |
| Phase 2 - Journey/Card Backend | Mostly done | Stories, modules, bridges, SSML, ElevenLabs audio, and sliding-window rendering are live. Current remaining issue is retrying stale modules left by earlier ElevenLabs 429s. |
| Phase 3 - Library UI | Done enough to use | Library shows live story cards and delete actions. |
| Phase 4 - Journey UI | Partial | Ready modules can be opened/tested in a polished playback route, but the full journey timeline/map is not complete. |
| Phase 5 - Module Playback Runtime | Partial v1 | Playback UI and session bootstrap exist. True live realtime agent wiring remains. |
| Later Phases E-J | Not started | Sessions UI, Concierge registry, dashboard discovery, search, multimodal front agent, production billing/observability are still future phases. |

## What We Changed This Session

### 0. Later update: animated covers, playback v1, and ElevenLabs voice rules

After the first version of this handoff was written, the next continuation added:

- Animated SVG cover agent:
  - `services/relay/src/pipeline/cover/*`
  - LLM prompt for animated SVG cover generation.
  - Lightweight SVG sanitizer.
  - Function factory integration with fallback to deterministic default cover art.
  - Tests for sanitizer, cover agent, cover factory, and story factory injection.
- Module Playback runtime v1:
  - New 75/25 module route.
  - Realtime orb component.
  - Transcript/scroll-to-seek surface.
  - Player controls.
  - Voice modulation panel.
  - Chat/tool rail.
  - `realtimePlaybackSession` callable.
  - Provider order: ElevenLabs Conversational AI signed URL when configured, OpenAI Realtime client secret when configured, local stub otherwise.
- ElevenLabs voice/effect hardening:
  - Enricher now rewrites `[character: Ember]` to `[voice: Bella]` when the detected character has a configured voice alias.
  - Broken placeholders like `[charector:{name of charecotr}]` are stripped before validation.
  - Shared NMD now understands `[voice: ...]` and ElevenLabs v3 multiword tags like `[clears throat]`, `[gentle footsteps]`, `[laughs harder]`.
  - TTS formatter keeps audio tags inside the current voice turn so Text to Dialogue receives tags with the correct `voice_id`.
  - Multi-voice modules no longer silently downgrade to single-voice Text to Speech when over the Text-to-Dialogue limit; they fail clearly so the module can be split instead of flattening to George.
  - New modules are capped at 1,600 NMD characters to keep ElevenLabs dialogue payloads smaller after intro/outro bridges are added.
  - Structurer-detected characters are assigned non-default ElevenLabs voice aliases from `ELEVENLABS_VOICE_MAP_JSON`, or from explicit `ELEVENLABS_CHARACTER_VOICE_ALIASES`.
- Env docs now include `ELEVENLABS_CHARACTER_VOICE_ALIASES`.
- Firebase functions and hosting were redeployed after the update.

### 1. Fixed document upload jobs failing with status errors

Symptom:

- Uploaded docs showed `status: failed`.
- Cloud/Firestore showed import jobs failing with a state mismatch:
  - expected `COMPILING`
  - found `EXTRACTING`

Root cause:

- `runImportJob` wrote the job to `EXTRACTING`.
- The Track B import pipeline emitted later events like `ENRICHING` and `COMPILING`.
- Those intermediate statuses were recorded as events but were not persisted to the job doc.
- Final update tried `previousStatus: "COMPILING"` while the actual job doc still said `EXTRACTING`.

Fix:

- `functions/src/workers/runImportJob.ts`
  - Persists intermediate statuses from pipeline events.
  - Skips terminal/non-useful status writes like `PENDING`, `EXTRACTING`, `DONE`, `FAILED`, `NEEDS_REVIEW`.
  - Final `DONE` update now carries both `finalNmd` and compiled `ssml`.
- `functions/src/workers/firestoreJobStore.ts`
  - Writes `finalNmd` and `ssml` onto the job document.
- `functions/src/workers/runImportJob.test.ts`
  - Added status-transition enforcement.
  - Happy path now expects:
    - `EXTRACTING`
    - `ENRICHING`
    - `COMPILING`
    - `DONE`
  - Verifies final job has `finalNmd` and `ssml`.

Result:

- The previously failed PDF import jobs were requeued.
- They completed import and linked to story docs.

### 2. Fixed finalized import jobs not creating usable story docs

Symptom:

- Requeued import jobs reached `DONE`, but the downstream story factory did not have the finalized story text it expected.

Root cause:

- Import jobs only stored output paths like `outputs.nmdPath`.
- `createStoryFromJob` expects the final NMD on the job doc as `finalNmd` or `enrichedNmd`.

Fix:

- Persist `finalNmd: result.nmd`.
- Persist `ssml: result.compiled.ssml`.

Result:

- Requeued import jobs produced story IDs:
  - `cyppLqrUuszWrCUgs9Nu`
  - `FvRdkG5CIM5sJEjqF7wb`

### 3. Fixed bridge writer failure blocking the whole modularizer

Symptom:

- Imported stories reached `MODULARIZING`, but module creation stopped with:
  - `Bridge writer failed after 2 attempt(s): Later module intro did not reference prior-module context.`

Root cause:

- The bridge writer was allowed to throw all the way out of `runJourneyCardPipeline`.
- One bridge-validation miss killed the entire story modularization.

Fix:

- `functions/src/orchestrators/journeyCardPipeline.ts`
  - Added `createModuleBridges`.
  - If the bridge writer throws, the orchestrator logs the failure and uses deterministic fallback bridges.
  - This only affects bridge text. TTS rendering still fails honestly if the provider fails.
- `functions/src/orchestrators/journeyCardPipeline.test.ts`
  - Added regression test proving module creation continues when bridge writing throws.

Result:

- Bridge formatting failures no longer leave uploaded stories with zero cards/modules.

### 4. Fixed partial module sets being treated as complete

Symptom:

- A prior failed run left a partial `module-001` covering only part of the story.
- The pipeline saw that a module existed and rendered it instead of rebuilding the whole module set.
- Example observed:
  - `finalNmdChars = 6894`
  - old `module-001` body covered only `0..1265`

Root cause:

- Resume logic checked only:
  - modules length > 0
  - no module exceeded the TTS character cap
- It did not verify that modules covered the full `finalNmd` contiguously.

Fix:

- Added `shouldRecreateModules`.
- The orchestrator now rebuilds modules if:
  - no modules exist
  - any module is oversized
  - module ranges are non-contiguous
  - a module body does not match its range in `finalNmd`
  - the final module does not reach the end of `finalNmd`

Result:

- The tested PDF story now splits into 4 full-coverage modules:
  - `0..1265`
  - `1265..3370`
  - `3370..5843`
  - `5843..6894`

### 5. Fixed ElevenLabs concurrency behavior

Symptom:

- With two imported stories rendering at once, ElevenLabs returned:
  - `429 Too Many Requests`
  - `concurrent_limit_exceeded`
  - account max concurrent requests: 3

Root cause:

- The roadmap/pavemap wanted first `N=3` modules rendered in parallel.
- That is safe for a single story only if no other story is rendering.
- Two stories rendering three modules each can hit 6 concurrent ElevenLabs calls.

Fix:

- Changed `renderModulesById` from `Promise.all(...)` to a sequential loop.
- Added a regression test proving selected modules render one at a time inside one function invocation.

Intentional deviation from PAVEMAP:

- PAVEMAP Phase 2.7 says initial bootstrap renders first N=3 modules in parallel.
- We kept the bounded window concept but made rendering sequential per invocation to respect the real ElevenLabs account limit.
- This is slower but much more reliable for the current account.

Result:

- Deployed functions now avoid fan-out inside one modularizer invocation.
- Existing stale modules from the earlier 429 still need to be retriggered or reset.

### 6. ElevenLabs-only TTS direction

User decision:

- Use ElevenLabs for TTS now.
- Do not keep Gemini fallback.

Implemented/kept:

- ElevenLabs is the runtime TTS provider.
- The app requires:
  - `ELEVENLABS_API_KEY`
  - `ELEVENLABS_VOICE_ID_DEFAULT`
  - optional voice map env for named/character voices
- The code supports speech and dialogue-style routing through the ElevenLabs client.
- Secrets are not documented here.

Known provider constraints:

- Free-tier/unusual-activity blocks can happen at the provider/account level.
- Paid/credited accounts can still hit concurrent request limits.
- Current code mitigates concurrency inside one invocation, but global cross-function throttling is still not a full queue yet.

### 7. UI/product changes from this session

These changes happened across the session before this handoff:

- The app was redesigned toward a darker, premium, glassmorphic look.
- The create terminal was cleaned up:
  - prompt duplication fixed
  - suggestions removed
  - file import moved into the create/chat terminal flow
- Upload flow direction changed:
  - file import should happen from the create terminal attachment path
  - upload attaches file, send triggers the create/import pipeline path
- Mock data/fallback UI was rejected by user requirement:
  - if real backend data fails, the app should show the real failure instead of fake cards.
- Library reflects live stories.
- Delete story/book behavior was added.
- Module/player route became testable enough to open ready modules.

## Live Verification State

### Commands run successfully

Latest relevant checks passed:

```text
corepack pnpm --filter @narrio/functions test -- journeyCardPipeline runImportJob createStoryFromJob onJobFinalized
Result: 4 test files passed, 20 tests passed

corepack pnpm --filter @narrio/functions typecheck
Result: passed

corepack pnpm --filter @narrio/functions build
Result: functions bundle built successfully

firebase deploy --only functions
Result: deploy complete
```

Deploy warnings:

- Node.js 20 runtime is deprecated as of 2026-04-30 and will be decommissioned on 2026-10-30.
- `firebase-functions` package is outdated.
- These warnings did not block deploy.

### Live Firestore smoke status

Two previously failed PDF import stories were inspected.

Story `FvRdkG5CIM5sJEjqF7wb`:

```text
status: READY
moduleCount: 4
module-001: READY, audio duration 111.484s
module-002: READY, audio duration 150.194s
module-003: READY, audio duration 167.226s
module-004: PENDING
```

This is the best current live success case:

- PDF upload/import completed.
- Story doc exists.
- Modularizer created 4 full-coverage modules.
- First 3 modules have ElevenLabs audio.
- Story is READY.

Story `cyppLqrUuszWrCUgs9Nu`:

```text
status: MODULARIZING
moduleCount: 4
module-001: STALE, ElevenLabs 429 concurrent_limit_exceeded
module-002: STALE, ElevenLabs 429 concurrent_limit_exceeded
module-003: STALE, ElevenLabs 429 concurrent_limit_exceeded
module-004: PENDING
```

This story has correct module coverage, but stale audio state remains from before the sequential-render deploy. It should be retriggered/reset and rendered again against the latest code.

## Current Git State

Original note from the first handoff version:

```text
functions/src/orchestrators/journeyCardPipeline.ts
functions/src/orchestrators/journeyCardPipeline.test.ts
functions/src/workers/firestoreJobStore.ts
functions/src/workers/runImportJob.ts
functions/src/workers/runImportJob.test.ts
codexjob2.md
```

The later continuation added the animated cover agent, playback runtime v1, realtime session callable, and ElevenLabs voice/effect rules listed above. Those changes were built, tested, deployed, and should be committed together with this updated handoff.

## What The User Can Test Right Now

Best test path:

1. Open the app.
2. Go to Library.
3. Open story `guardians of horsa ch7 script` corresponding to `FvRdkG5CIM5sJEjqF7wb`.
4. Open one of the first 3 modules.
5. Test playback from the module/player route.

Expected:

- Library card exists.
- Story opens.
- First 3 modules should be READY.
- Audio URL should exist for first 3 modules.

New upload test:

1. Use the create terminal attachment/upload flow.
2. Upload a PDF.
3. Send it through the pipeline.
4. Expected backend path:
   - generation job starts
   - status moves through extraction/enrichment/compilation
   - job stores `finalNmd`
   - story doc created
   - module subcollection created
   - first module window renders sequentially with ElevenLabs

If it fails now, it should fail with a real backend/provider error instead of silently showing mock cards.

## Remaining Blockers / Next Actions

Highest priority:

1. Retrigger `cyppLqrUuszWrCUgs9Nu` after the sequential ElevenLabs deploy so its stale 429 modules can render again.
2. Verify a brand-new PDF upload from the create terminal end-to-end.
3. Commit the current code and this handoff doc.
4. QA the module/player route with the READY story and actual audio playback.
5. Add a proper global TTS queue/throttle if concurrent user uploads keep hitting ElevenLabs account limits.

Then continue roadmap order:

1. Wire true realtime agent execution:
   - connect ElevenLabs signed URL / OpenAI client secret from `realtimePlaybackSession` to browser audio/WebRTC
   - bind actual tool calls to pause/resume/seek/rewrite/regenerate
   - persist useful realtime events without storing child audio
2. Finish Phase 4 Journey UI polish:
   - module timeline
   - status badges
   - ready/stale/retry states
   - player routing
3. Later:
   - Concierge/A2A registry
   - Sessions UI
   - dashboard discovery
   - search
   - production billing/monitoring/sign-in

## Important Cautions

- Do not reintroduce mock story cards as a fallback. User explicitly wants real pipeline failures to surface.
- Do not add Gemini TTS fallback. User explicitly chose ElevenLabs-only for now.
- Do not paste or document API keys in repo files.
- The current sequential renderer is a pragmatic reliability change against ElevenLabs limits. If the account limit increases later, this can be changed to a real bounded queue instead of simple sequential rendering.
- Function deploy currently succeeds but warns about Node.js 20 decommissioning on 2026-10-30. Runtime upgrade should be scheduled before that date.
