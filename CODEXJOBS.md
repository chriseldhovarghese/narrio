# Codex Jobs Log

This file is the persistent implementation log for Codex work in this repository. Every entry should state exactly what was inspected, changed, and verified.

## 2026-05-21 00:59:09 -07:00

### User Request

- Read the repository files and understand the full Narrio direction.
- Start with the story pipeline.
- Create `CODEXJOBS.md` and log work with exact precision.
- Treat Phase 0a as the first implementation target: Narrio Markdown spec and compiler under `packages/shared/src/nmd/`.

### Repository State Observed

- Current working directory: `C:\Users\chris\downloads\recallai\narrio`.
- The directory is not currently a Git repository from this path; `git status --short` returned: `fatal: not a git repository (or any of the parent directories): .git`.
- Present root files and directories:
  - `README.md`
  - `docs/`
- No source scaffold exists yet for:
  - `apps/`
  - `services/`
  - `functions/`
  - `packages/`
  - `infra/`
  - `package.json`
  - `pnpm-workspace.yaml`
- Therefore `packages/shared/src/nmd/` does not exist yet and Phase 0a will require creating the workspace/source scaffold or at least the shared package subtree.

### Files Read

- `README.md` - 93 lines.
- `docs/STORY_PIPELINE.md` - 467 lines.
- `docs/STORY_PIPELINE_IMPLEMENTATION.md` - 269 lines.
- `docs/ARCHITECTURE.md` - 315 lines.
- `docs/DATA_MODEL.md` - 281 lines.
- `docs/PIPELINES.md` - 221 lines.
- `docs/FRONTEND.md` - 680 lines.
- `docs/STACK_AND_DEPLOYMENT.md` - 217 lines.
- `docs/ROADMAP.md` - 214 lines.

### Commands Run

- `Get-ChildItem -Force`
  - Confirmed only `docs/` and `README.md` are present at repo root.
- `rg --files`
  - Listed all repository files visible from the current directory.
- `git status --short`
  - Failed because the current directory has no `.git` parent.
- `Get-Content -Raw README.md`
  - Read the project overview, MVP scope, architecture map, docs map, and design principles.
- `Get-Content -Raw docs\STORY_PIPELINE.md`
  - Read the full story pipeline design.
- `Get-Content -Raw docs\STORY_PIPELINE_IMPLEMENTATION.md`
  - Read the full Phase 0a-0h implementation plan.
- `Get-Content -Raw docs\ARCHITECTURE.md`
  - Read the realtime architecture, playback FSM, service responsibilities, and failure model.
- `Get-Content -Raw docs\DATA_MODEL.md`
  - Read Firestore/storage layout, shared types, indexes, rules, and invariants.
- `Get-Content -Raw docs\PIPELINES.md`
  - Read ingestion, EPUB/TXT parsing, chunking, character extraction, embeddings, and retrieval design.
- `Get-Content -Raw docs\FRONTEND.md`
  - Read frontend routes, Reader UX, Library, Story Map, Studio, component tree, tokens, motion, mobile, and accessibility guidance.
- `Get-Content -Raw docs\STACK_AND_DEPLOYMENT.md`
  - Read the intended stack, environment variables, local development, deployment topology, CI/CD, observability, and privacy posture.
- `Get-Content -Raw docs\ROADMAP.md`
  - Read the MVP roadmap, Phase 1b scope, definition of done, exclusions, and Phase 2 scale notes.
- `rg "^(#|##|###)" docs README.md`
  - Extracted headings across all docs to verify coverage and structure.
- `Get-ChildItem docs | Select-Object Name,Length,LastWriteTime`
  - Captured documentation file sizes and timestamps.
- Line count command over all docs and `README.md`
  - Captured exact line counts listed above.
- `Get-Date -Format "yyyy-MM-dd HH:mm:ss zzz"`
  - Captured the timestamp for this log entry.

### Gist Captured

- Narrio is a voice-first children's storytelling product where narration and realtime conversation are separate audio paths sharing one client `AudioContext`.
- The core product loop is: narrated story, child interruption, contextual in-character response, then narration resumes one sentence earlier.
- The system target is intentionally small for MVP: Vite/React web app, Cloud Run relay, Firebase Functions, Firestore, Firebase Storage, OpenAI Realtime, ElevenLabs TTS, and OpenAI embeddings.
- The new story pipeline has two tracks:
  - Track A: generated stories from chat, using Structurer, Validator, and Enricher agents.
  - Track B: imported stories from files, using extraction/OCR then Enricher only.
- Both tracks converge on Narrio Markdown (`.nmd`) as the canonical artifact.
- Narrio Markdown is creator-readable Markdown plus frontmatter, chapter metadata, and inline narration directives.
- The Enricher is the keystone agent because both generated and imported stories need it.
- Agents must be stateless and communicate only through the orchestrator and Firestore scratchpad.
- No LangGraph, LangChain, message bus, Kafka, Postgres, Pinecone, or Redis are intended for Phase 1.
- Export to `.md` and `.pdf` must be deterministic from `.nmd`; agents are not re-run for export.
- Main parser integration strips directives for chunk prose while preserving directives in a parallel field for TTS-time overlay.

### Phase 0a Implementation Constraints Captured

- First build target: `packages/shared/src/nmd/`.
- Phase 0a is pure TypeScript with no LLM calls.
- Required files from the plan:
  - `packages/shared/src/nmd/spec.ts`
  - `packages/shared/src/nmd/parser.ts`
  - `packages/shared/src/nmd/compiler.ts`
  - `packages/shared/src/nmd/parser.test.ts`
  - `packages/shared/src/nmd/fixtures/`
- Parser output should represent frontmatter, chapters, block metadata, prose blocks, and inline directives.
- Compiler output should be deterministic and return at least:
  - `ssml: string`
  - `ambientCues: AmbientCue[]`
  - `captionMarks: Mark[]`
- Unknown directives must be stripped and logged, not treated as fatal errors.
- Multiple directives on one line apply in order.
- Inline directives apply forward until overridden or chapter end.
- Sentence break marker `⎵` acts as a natural pause and sentence boundary marker.
- Pause aliases:
  - `short` = 300ms
  - `medium` = 600ms
  - `long` = 1200ms
- Story frontmatter required fields:
  - `title`
  - `author`
  - `ageRange`
  - `defaultVoice`
  - `defaultPace`
  - `defaultMood`
- Story frontmatter optional field:
  - `defaultSoundscape`
- Chapter metadata can override:
  - `mood`
  - `pace`
  - `ambient`
  - `voice`
- Supported inline directive families in the design:
  - `[emotion: curious]`
  - expression tags such as `[whispering]`, `[laughing]`, `[excited]`
  - `[pace: 1.1]`
  - `[pitch: -2st]`
  - `[character: dragon]`
  - `[pause: short]` / `[pause: 500ms]`
  - `[soundscape: rain]`
- Compiler target is ElevenLabs v3 audio tags plus SSML.

### Files Changed

- Added `CODEXJOBS.md`.

### Verification

- Verified documentation inventory with `rg --files`.
- Verified all visible repository files are documentation files or this newly added log.
- Verified there is no existing source tree yet, so no code tests can be run at this point.

## 2026-05-21 01:08:41 -07:00

### User Request

- Before Phase 0a execution, build the skeletal framework for the documented app/service/workspace layout.
- Create `apps/`, `services/`, `functions/`, `packages/`, and related root/infra files so Phase 0a has a real shared package target.

### Repository State Before Changes

- `rg --files` showed only:
  - `README.md`
  - `CODEXJOBS.md`
  - `docs/ARCHITECTURE.md`
  - `docs/DATA_MODEL.md`
  - `docs/FRONTEND.md`
  - `docs/PIPELINES.md`
  - `docs/ROADMAP.md`
  - `docs/STACK_AND_DEPLOYMENT.md`
  - `docs/STORY_PIPELINE.md`
  - `docs/STORY_PIPELINE_IMPLEMENTATION.md`
- `node` exists at `C:\Program Files\nodejs\node.exe`.
- `corepack` exists at `C:\Program Files\nodejs\corepack.cmd`.
- `npm` exists at `C:\Program Files\nodejs\npm.ps1`.
- `pnpm` was not found as a direct command.
- `tsc` was not found as a direct command.

### Files Added

- Root workspace/config:
  - `package.json`
  - `pnpm-workspace.yaml`
  - `tsconfig.base.json`
  - `.gitignore`
  - `.env.example`
- Shared package:
  - `packages/shared/package.json`
  - `packages/shared/tsconfig.json`
  - `packages/shared/src/index.ts`
  - `packages/shared/src/story.ts`
  - `packages/shared/src/playback.ts`
  - `packages/shared/src/realtime.ts`
- Web app shell:
  - `apps/web/package.json`
  - `apps/web/tsconfig.json`
  - `apps/web/vite.config.ts`
  - `apps/web/index.html`
  - `apps/web/src/main.tsx`
  - `apps/web/src/App.tsx`
  - `apps/web/src/styles/tokens.css`
- Relay service shell:
  - `services/relay/package.json`
  - `services/relay/tsconfig.json`
  - `services/relay/Dockerfile`
  - `services/relay/src/server.ts`
  - `services/relay/src/narrationChannel.ts`
  - `services/relay/src/realtimeChannel.ts`
  - `services/relay/src/orchestrator.ts`
  - `services/relay/src/providers/elevenlabs.ts`
  - `services/relay/src/providers/openaiTts.ts`
  - `services/relay/src/context/retrieve.ts`
  - `services/relay/src/pipeline/orchestrator.ts`
- Firebase Functions shell:
  - `functions/package.json`
  - `functions/tsconfig.json`
  - `functions/src/index.ts`
  - `functions/src/api/createStory.ts`
  - `functions/src/api/createSession.ts`
  - `functions/src/api/deleteStory.ts`
  - `functions/src/triggers/onStoryUpload.ts`
  - `functions/src/parser/epub.ts`
  - `functions/src/parser/txt.ts`
  - `functions/src/parser/chunk.ts`
  - `functions/src/parser/characters.ts`
  - `functions/src/parser/embed.ts`
- Infra:
  - `infra/firebase.json`
  - `infra/firestore.rules`
  - `infra/storage.rules`
  - `infra/firestore.indexes.json`

### Files Modified After Initial Add

- `package.json`
  - Updated Firebase commands to use `--config infra/firebase.json`.
- `packages/shared/tsconfig.json`
  - Added `module: NodeNext` and `moduleResolution: NodeNext`.
- `packages/shared/src/index.ts`
  - Switched relative exports to `.js` specifiers for Node ESM compatibility.
- `services/relay/tsconfig.json`
  - Added `module: NodeNext` and `moduleResolution: NodeNext`.
- `services/relay/Dockerfile`
  - Changed install command to `pnpm install --no-frozen-lockfile` because no lockfile exists yet.
- `services/relay/src/server.ts`
  - Imported `randomUUID` from `node:crypto` instead of relying on an ambient global.
- `functions/tsconfig.json`
  - Added `module: NodeNext` and `moduleResolution: NodeNext`.
- `functions/src/index.ts`
  - Switched relative exports to `.js` specifiers for Node ESM compatibility.
- `functions/src/parser/txt.ts`
  - Switched type import to `./epub.js`.
- `functions/src/parser/chunk.ts`
  - Switched type import to `./epub.js`.
- `infra/firebase.json`
  - Changed paths to repo-root-relative paths usable with `firebase --config infra/firebase.json`.
  - Added Firestore rules/indexes config.
  - Added Storage rules config.

### Commands Run

- `rg --files`
  - Confirmed the pre-scaffold file inventory.
- `Get-Content -Raw CODEXJOBS.md`
  - Read the existing job log before appending.
- `Get-Command pnpm -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source`
  - Confirmed `pnpm` is not directly available.
- `Get-Command node -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source`
  - Confirmed Node is available.
- `Get-Command corepack -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source`
  - Confirmed Corepack is available.
- `Get-Command npm -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source`
  - Confirmed npm is available.
- `Get-Command tsc -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source`
  - Confirmed `tsc` is not directly available.
- `node -e "const fs=require('fs'); const files=[...]; for (const f of files) JSON.parse(fs.readFileSync(f,'utf8')); console.log('json ok', files.length);"`
  - Parsed 12 JSON files successfully.
- `rg --files`
  - Confirmed the post-scaffold file inventory.
- `Get-Date -Format "yyyy-MM-dd HH:mm:ss zzz"`
  - Captured the timestamp for this log entry.

### Verification

- JSON syntax validated for 12 files:
  - `package.json`
  - `packages/shared/package.json`
  - `apps/web/package.json`
  - `services/relay/package.json`
  - `functions/package.json`
  - `tsconfig.base.json`
  - `packages/shared/tsconfig.json`
  - `apps/web/tsconfig.json`
  - `services/relay/tsconfig.json`
  - `functions/tsconfig.json`
  - `infra/firebase.json`
  - `infra/firestore.indexes.json`
- Full TypeScript build was not run because dependencies are not installed and `pnpm` is not directly available yet.

### Implementation Notes

- The scaffold follows the documented workspace shape:
  - `apps/web` for the Vite React frontend.
  - `services/relay` for the Cloud Run WebSocket relay.
  - `functions` for Firebase Functions.
  - `packages/shared` for shared TypeScript contracts.
  - `infra` for Firebase config, rules, and indexes.
- `packages/shared/src/nmd/` is intentionally not created yet; that remains the Phase 0a implementation target.
- Placeholder backend functions return explicit "not implemented yet" responses or throw explicit errors, so unfinished runtime paths fail visibly during development.
- The web shell is intentionally minimal and exists only to prove the frontend package boundary and app entry point.

## 2026-05-21 01:25:13 -07:00

### User Request

- Continue with Phase 0a after the scaffold.
- Install workspace tooling as needed.
- Implement Narrio Markdown spec, parser, compiler, fixtures, and tests under `packages/shared/src/nmd/`.
- Keep `CODEXJOBS.md` precise.

### Dependency Install

- Tried `corepack enable pnpm`.
  - Failed with `EPERM` writing to `C:\Program Files\nodejs\pnpx`.
- Retried `corepack enable pnpm` with escalated permissions.
  - Failed with `EPERM` writing to `C:\Program Files\nodejs\pnpm`.
- Tried `corepack pnpm --version`.
  - Failed because Corepack needed to create `C:\Users\chris\AppData\Local\node\corepack\v1`.
- Ran `corepack pnpm install` with escalated permissions.
  - Succeeded.
  - Added `pnpm-lock.yaml`.
  - Installed dependencies for all 5 workspace projects.
  - Reported 3 deprecated subdependencies: `node-domexception@1.0.0`, `uuid@8.3.2`, `uuid@9.0.1`.

### Files Added

- Phase 0a NMD module:
  - `packages/shared/src/nmd/index.ts`
  - `packages/shared/src/nmd/spec.ts`
  - `packages/shared/src/nmd/parser.ts`
  - `packages/shared/src/nmd/compiler.ts`
  - `packages/shared/src/nmd/parser.test.ts`
- Phase 0a fixtures:
  - `packages/shared/src/nmd/fixtures/basic-emotion.nmd`
  - `packages/shared/src/nmd/fixtures/basic-emotion.ssml`
  - `packages/shared/src/nmd/fixtures/chapter-overrides.nmd`
  - `packages/shared/src/nmd/fixtures/chapter-overrides.ssml`
  - `packages/shared/src/nmd/fixtures/expressions-and-pauses.nmd`
  - `packages/shared/src/nmd/fixtures/expressions-and-pauses.ssml`
  - `packages/shared/src/nmd/fixtures/soundscape-breaks.nmd`
  - `packages/shared/src/nmd/fixtures/soundscape-breaks.ssml`
  - `packages/shared/src/nmd/fixtures/character-pitch.nmd`
  - `packages/shared/src/nmd/fixtures/character-pitch.ssml`
  - `packages/shared/src/nmd/fixtures/unknown-directive.nmd`
- Vitest configs:
  - `packages/shared/vitest.config.ts`
  - `apps/web/vitest.config.ts`
  - `functions/vitest.config.ts`
  - `services/relay/vitest.config.ts`

### Files Modified

- `.gitignore`
  - Added `*.tsbuildinfo`.
- `package.json`
  - Changed root scripts to invoke `corepack pnpm` instead of bare `pnpm`, because direct `pnpm` is not available on this machine.
- `packages/shared/package.json`
  - Changed `test` script to `vitest run --config vitest.config.ts`.
- `packages/shared/src/index.ts`
  - Exported the new NMD module.
- `apps/web/package.json`
  - Changed `test` script to `vitest run --config vitest.config.ts`.
- `functions/package.json`
  - Changed `test` script to `vitest run --config vitest.config.ts`.
- `services/relay/package.json`
  - Changed `test` script to `vitest run --config vitest.config.ts`.
- `functions/tsconfig.json`
  - Removed `rootDir` so workspace path aliases can typecheck against shared source.
- `services/relay/tsconfig.json`
  - Removed `rootDir` so workspace path aliases can typecheck against shared source.

### NMD Spec Implemented

- Defined story frontmatter shape:
  - `title`
  - `author`
  - `ageRange`
  - `defaultVoice`
  - `defaultPace`
  - `defaultMood`
  - optional `defaultSoundscape`
- Defined chapter metadata shape:
  - `mood`
  - `pace`
  - `ambient`
  - `voice`
- Defined inline AST node types:
  - text
  - sentence break
  - directive
- Defined supported directive families:
  - `emotion`
  - expression tags: `whispering`, `laughing`, `excited`
  - `pace`
  - `pitch`
  - `character`
  - `pause`
  - `soundscape`
  - `unknown`
- Defined pause normalization:
  - `short` -> `300ms`
  - `medium` -> `600ms`
  - `long` -> `1200ms`
- Defined mood validation:
  - `cozy`
  - `dramatic`
  - `whispered`
  - `bedtime`

### Parser Implemented

- `parseNmd(source: string): NmdDocument`
  - Normalizes Windows newlines.
  - Parses required frontmatter.
  - Parses chapter headings.
  - Parses optional chapter metadata lines.
  - Parses paragraph blocks.
  - Parses inline text, directives, and sentence break markers.
  - Throws on missing frontmatter, unterminated frontmatter, missing required frontmatter fields, invalid numbers, invalid moods, and malformed chapter structure.
- `parseInlineContent(raw: string): NmdInlineNode[]`
  - Preserves directive order.
  - Classifies known directives.
  - Classifies forward-compatible unknown directives without throwing.
- `stripNarrioDirectives(source: string): string`
  - Removes inline directives.
  - Removes chapter metadata lines.
  - Removes sentence break markers.

### Compiler Implemented

- `compileNmd(input: string | NmdDocument): CompileNmdResult`
  - Produces deterministic SSML.
  - Produces ambient cues.
  - Produces caption marks for sentence break markers.
  - Produces unknown directive logs.
  - Applies chapter voice and pace defaults.
  - Applies inline directives forward until overridden.
  - Handles multiple directives in source order.
  - Strips unknown directives from SSML while logging them.
  - Converts pause directives to SSML `<break>` tags.
  - Converts sentence break markers to a `250ms` SSML break plus caption mark.
  - Converts emotion/expression directives to ElevenLabs v3-style audio tags inside SSML text.
  - Uses character directive as the voice name until overridden.
  - Uses pitch and pace in SSML `<prosody>`.

### Test Coverage Added

- Added 33 Vitest tests in `packages/shared/src/nmd/parser.test.ts`.
- Covered:
  - frontmatter parsing
  - chapter parsing
  - chapter metadata parsing
  - paragraph block parsing
  - required frontmatter failures
  - newline normalization
  - every directive family
  - sentence break markers
  - directive ordering
  - unknown directives
  - directive stripping
  - five NMD-to-SSML fixture comparisons
  - ambient cue output
  - caption mark output
  - named pause normalization
  - compiler purity for identical input

### Verification Commands

- `corepack pnpm --filter @narrio/shared typecheck`
  - Passed.
- `corepack pnpm --filter @narrio/shared test`
  - Passed: 33 tests.
- `corepack pnpm typecheck`
  - Passed for `packages/shared`, `apps/web`, `functions`, and `services/relay`.
- `corepack pnpm test`
  - Passed.
  - `packages/shared`: 33 tests passed.
  - `apps/web`, `functions`, and `services/relay`: no test files yet, exited with code 0 due package-local Vitest configs.
- `corepack pnpm build`
  - Passed.
  - `packages/shared`: TypeScript build passed.
  - `functions`: TypeScript build passed.
  - `services/relay`: TypeScript build passed.
  - `apps/web`: TypeScript + Vite production build passed.

### Notes

- Root `pnpm test` initially failed because Vitest in empty packages walked upward and loaded an unrelated `C:\Users\chris\Downloads\vite.config.ts`; package-local Vitest configs fixed this.
- `apps/web` initially used `jsdom` in its empty Vitest config, but `jsdom` is not installed; changed it to `node` until browser/component tests exist.
- `packages/shared/tsconfig.tsbuildinfo` was generated by TypeScript during verification and is now ignored by `.gitignore`.

## 2026-05-21 01:33:08 -07:00

### User Request

- Proceed from Phase 0a into the next pipeline phase.
- Implement the standalone Enricher agent from Phase 0b.

### Files Added

- `services/relay/src/pipeline/llm/vertex.ts`
  - Thin Vertex Gemini REST client boundary.
  - Defines `PipelineLlmClient`, `GenerateTextRequest`, and `GenerateTextResponse`.
  - Supports injected `fetch`, explicit `VERTEX_AI_ACCESS_TOKEN`, or Cloud Run metadata-server token lookup.
  - Uses `VERTEX_AI_PROJECT_ID` or `GOOGLE_CLOUD_PROJECT`.
  - Uses `VERTEX_AI_LOCATION`, defaulting to `us-central1`.
  - Uses model env overrides:
    - `VERTEX_AI_GEMINI_FLASH_MODEL`
    - `VERTEX_AI_GEMINI_PRO_MODEL`
- `services/relay/src/pipeline/agents/enricher.prompt.md`
  - Versioned Enricher prompt.
  - Requires JSON-only output.
  - Requires byte-for-byte prose preservation after directive stripping.
  - Warns not to add spaces for directives.
  - Lists allowed NMD directives.
- `services/relay/src/pipeline/agents/enricher.ts`
  - Implements `enrich(input, options)`.
  - Defines `EnricherInput`, `EnricherOutput`, and `EnricherOptions`.
  - Loads prompt markdown with an embedded fallback template for compiled runtime safety.
  - Builds prompts from chapter context, characters, previous chunk tail, age range, and clean chunk text.
  - Parses raw or fenced JSON LLM output.
  - Validates strict prose preservation using `parseInlineContent` from `@narrio/shared`.
  - Rejects excessive directive density.
  - Retries once by default.
  - Falls back to unchanged input text if both attempts fail.
  - Filters `characterMentions` to known characters only.
- `services/relay/src/pipeline/agents/enricher.test.ts`
  - Adds 10 tests with an injected fake LLM.

### Files Modified

- No package dependencies were added for Phase 0b.
- No existing runtime entry points were wired to call the Enricher yet; this phase keeps it standalone as planned.

### Enricher Behavior Implemented

- Normal success:
  - Calls Gemini Flash through the injected/default LLM client.
  - Returns enriched NMD, character mentions, and expression density.
- Prose preservation:
  - Strips NMD inline directive nodes and compares resulting text exactly to the input chunk.
  - Any prose drift causes a retry.
- Retry:
  - Second attempt includes the prior validation failure reason in the prompt.
  - Default max attempts is 2.
- Fallback:
  - If all attempts fail, returns the original chunk unchanged.
  - Expression density is `0`.
  - Character mentions are still derived from known characters present in the original prose.
- Character handling:
  - LLM-provided character mentions are intersected with the known `characters` list.
  - Known characters present in prose are included even if the LLM omits them.
- Density:
  - Directive count must not exceed sentence count.
  - `expressionDensity = directiveCount / sentenceCount`.
- Vertex client:
  - Uses REST `generateContent`.
  - Parses text from `candidates[0].content.parts`.
  - Returns token counts when Vertex usage metadata includes them.

### Test Coverage Added

- Valid enriched output from fake LLM.
- Retry after prose drift.
- Fallback unchanged after invalid JSON plus prose drift.
- Fallback unchanged after excessive directive density.
- Character mention filtering.
- Exact prose preservation validation.
- Prose drift rejection.
- Fenced JSON response parsing.
- Invalid JSON response parsing.
- Prompt interpolation.

### Commands Run

- `rg --files services\relay packages\shared`
  - Inspected the relay/shared file tree before implementation.
- `Get-Content -Raw services\relay\package.json`
  - Checked relay scripts and dependencies.
- `Get-Content -Raw services\relay\tsconfig.json`
  - Checked relay TypeScript config.
- `Get-Content -Raw packages\shared\src\nmd\parser.ts`
  - Checked existing NMD parser exports and behavior before using it in Enricher validation.
- `corepack pnpm --filter @narrio/relay typecheck`
  - Initially failed once due `exactOptionalPropertyTypes` in `vertex.ts`.
  - Passed after omitting undefined token fields.
- `corepack pnpm --filter @narrio/relay test`
  - Initially failed because strict prose preservation rejected directive-added spaces in test fixtures.
  - Passed after tests and prompt were aligned to zero-width directive insertion.
- `corepack pnpm typecheck`
  - Passed.
- `corepack pnpm test`
  - Passed.
- `corepack pnpm build`
  - Passed.
- `Get-Date -Format "yyyy-MM-dd HH:mm:ss zzz"`
  - Captured this log timestamp.

### Verification

- Full workspace typecheck passed:
  - `packages/shared`
  - `apps/web`
  - `functions`
  - `services/relay`
- Full workspace test passed:
  - `packages/shared`: 33 tests passed.
  - `services/relay`: 10 tests passed.
  - `apps/web`: no tests yet, exited code 0.
  - `functions`: no tests yet, exited code 0.
- Full workspace build passed:
  - `packages/shared`: TypeScript build passed.
  - `functions`: TypeScript build passed.
  - `services/relay`: TypeScript build passed.
  - `apps/web`: TypeScript + Vite production build passed.

### Notes

- The Enricher is standalone and not orchestrator-wired yet; that belongs to Phase 0c/0e depending on track.
- The Vertex client is dependency-free and uses REST plus bearer token auth. In production, Cloud Run service account metadata should provide the token; local dev can set `VERTEX_AI_ACCESS_TOKEN`.
- The prompt file and embedded fallback intentionally duplicate content so `dist` runtime does not fail if markdown files are not copied during build.
- The strict prose-preservation validator means directive insertion must be zero-width with respect to prose. Example valid insertion: `[emotion: curious]Ember`, not `[emotion: curious] Ember`.

## 2026-05-21 01:44:31 -07:00

### User Request

- Update the pipeline, README, and related docs to reflect the provider split:
  - ElevenLabs for primary narration
  - OpenAI Realtime for interruption / response handling
  - Vertex AI for the agent backend
  - OpenAI TTS as fallback
- State whether this changes anything already implemented.

### Files Updated

- `README.md`
  - Added a provider split section.
  - Updated the architecture block to show ElevenLabs narration, OpenAI TTS fallback, OpenAI Realtime, and Vertex AI agents.
  - Updated Phase 1a narration/interrupt scope to reflect the chosen providers.
- `docs/ARCHITECTURE.md`
  - Added a provider roles section covering narration, fallback TTS, Realtime, and Vertex AI agents.
- `docs/STACK_AND_DEPLOYMENT.md`
  - Updated backend service table to describe the relay as using Vertex AI for agents.
  - Clarified TTS as ElevenLabs primary with OpenAI fallback.
  - Added Vertex AI env vars to the example config.
  - Clarified local dev uses OpenAI, ElevenLabs, and Vertex AI credentials.
- `docs/STORY_PIPELINE.md`
  - Clarified provider-agnostic wording to state that narration uses ElevenLabs first with OpenAI TTS fallback, and that the agent layer stays on Vertex AI.
- `docs/ROADMAP.md`
  - Clarified the week 1 narration row to say ElevenLabs is the primary path and OpenAI TTS is fallback only.
- `.env.example`
  - Added `VERTEX_AI_PROJECT_ID`, `VERTEX_AI_LOCATION`, and `VERTEX_AI_ACCESS_TOKEN`.

### Verification

- Searched for lingering provider wording with `rg -n "ElevenLabs / OpenAI TTS|OpenAI TTS fallback|Vertex AI|provider-agnostic|Narration: ElevenLabs" README.md docs .env.example`.
- Confirmed the docs now explicitly describe the intended provider split.

### Impact on Existing Work

- No runtime code path changed in this pass.
- Existing Phase 0a / 0b implementations already match the architecture:
  - `services/relay/src/pipeline/llm/vertex.ts` already uses Vertex AI env vars.
  - `services/relay/src/pipeline/agents/enricher.ts` already consumes the Vertex client.
  - `services/relay/src/providers/elevenlabs.ts` and `services/relay/src/providers/openaiTts.ts` remain provider shells.
- The only practical implementation-facing change is the new Vertex env keys in the templates/docs.

## 2026-05-21 01:51:33 -07:00

### User Request

- Continue after the provider decision and documentation update.
- Proceed with the next story pipeline implementation phase.

### Phase Implemented

- Phase 0c partial skeleton: PDF extraction/OCR boundaries plus Track B end-to-end orchestration.

### Files Added

- `services/relay/src/pipeline/extractors/normalize.ts`
  - Added page text normalization.
  - Added repeated header/footer line removal.
  - Added standalone page-number removal.
  - Added hyphenated line-break repair and whitespace normalization.
- `services/relay/src/pipeline/extractors/ocr.ts`
  - Added `OcrClient` interface.
  - Added batched `ocrPdfPages` wrapper.
  - Added explicit unavailable-client error for scanned PDFs without a configured OCR adapter.
- `services/relay/src/pipeline/extractors/pdf.ts`
  - Added injected `PdfTextParser` boundary.
  - Added text-first extraction.
  - Added sparse-text detection.
  - Added OCR fallback when page images and an OCR client are provided.
- `services/relay/src/pipeline/extractors/normalize.test.ts`
  - Covered line-ending/space/hyphen normalization.
  - Covered repeated page-edge line removal.
- `services/relay/src/pipeline/extractors/pdf.test.ts`
  - Covered text-first extraction.
  - Covered sparse-text OCR fallback.
- `services/relay/src/pipeline/orchestrator.test.ts`
  - Covered Track B chunk splitting.
  - Covered imported-story NMD assembly.
  - Covered extraction -> enrichment -> compile status lifecycle.
- `functions/src/triggers/onJobCreated.ts`
  - Added Firestore trigger that records an initial import job event.
- `functions/src/triggers/onStoryUpload.test.ts`
  - Covered PDF upload detection.
  - Covered UID extraction from `users/{uid}/...` paths.

### Files Modified

- `services/relay/src/pipeline/orchestrator.ts`
  - Kept existing `GenerationJobStatus` and `nextPipelineStatus`.
  - Added `TrackBImportJob`, `PipelineStatusEvent`, `RunTrackBImportOptions`, and `RunTrackBImportResult`.
  - Added `runTrackBImport`.
  - Added `splitTextForEnrichment`.
  - Added `assembleTrackBNmd`.
  - Track B lifecycle now emits `EXTRACTING -> ENRICHING -> COMPILING -> DONE`.
  - Track B compiles final `.nmd` through the Phase 0a `compileNmd` implementation.
- `functions/src/index.ts`
  - Initialized Firebase Admin.
  - Exported `onJobCreated`.
- `functions/src/triggers/onStoryUpload.ts`
  - Replaced no-op trigger.
  - Added PDF-only upload filtering.
  - Added UID extraction from `users/{uid}/...` storage paths.
  - Added generation job creation in Firestore with `track: "import"` and `status: "PENDING"`.
  - Added explicit default bucket option so the trigger module can be imported in tests.

### Commands Run

- `rg --files`
  - Inspected current repository file tree.
- `Get-Content package.json`
  - Checked root scripts.
- `Get-Content services/relay/package.json`
  - Checked relay dependencies and scripts.
- `Get-Content functions/package.json`
  - Checked Functions dependencies and scripts.
- `Get-Content services/relay/src/pipeline/orchestrator.ts`
  - Read existing pipeline status skeleton.
- `Get-Content functions/src/triggers/onStoryUpload.ts`
  - Read existing no-op storage trigger.
- `Get-Content packages/shared/src/nmd/*`
  - Checked parser/compiler/spec exports before integrating Track B compilation.
- `corepack pnpm --filter @narrio/relay typecheck`
  - Passed.
- `corepack pnpm --filter @narrio/functions typecheck`
  - Passed.
- `corepack pnpm --filter @narrio/relay test`
  - First run failed because page-number removal was not implemented.
  - Passed after adding standalone page-number removal.
- `corepack pnpm --filter @narrio/functions test`
  - First run failed because `onObjectFinalized` needed an explicit bucket when imported in tests.
  - Passed after adding the trigger bucket option.
- `corepack pnpm typecheck`
  - Passed across all workspace packages.
- `corepack pnpm test`
  - Passed across all workspace packages.
- `corepack pnpm build`
  - Passed across all workspace packages.
- `Get-Date -Format "yyyy-MM-dd HH:mm:ss zzz"`
  - Captured this log timestamp.

### Verification

- Full workspace typecheck passed.
- Full workspace test passed:
  - `packages/shared`: 33 tests passed.
  - `services/relay`: 17 tests passed.
  - `functions`: 2 tests passed.
  - `apps/web`: no tests yet, exited code 0.
- Full workspace build passed.

### Notes

- This is a testable Phase 0c skeleton, not a live PDF/OCR provider integration.
- Real `pdf-parse` and Google Cloud Vision adapters are still pending.
- The orchestrator accepts injected parser/OCR/enricher clients so the provider adapters can be added without changing the lifecycle shape.

## 2026-05-21 02:32:26 -07:00

### User Request

- Continue after the Phase 0c skeleton.

### Work Completed

- Added production adapter boundaries for PDF text extraction and Google Vision OCR.
- Installed the runtime packages and updated the lockfile.

### Files Added

- `services/relay/src/pipeline/extractors/pdfParse.ts`
  - Added `createPdfParseTextParser`.
  - Uses dynamic import for `pdf-parse`.
  - Renders page text with `pagerender` when available.
  - Falls back to form-feed page splitting when page callbacks are not used.
  - Maps PDF title, author, and page count metadata.
- `services/relay/src/pipeline/extractors/pdfParse.test.ts`
  - Tests page collection through an injected fake `pdf-parse` module.
  - Tests form-feed fallback splitting.
- `services/relay/src/pipeline/extractors/visionOcr.ts`
  - Added `createGoogleVisionOcrClient`.
  - Uses dynamic import for `@google-cloud/vision`.
  - Extracts `fullTextAnnotation.text` first and falls back to `textAnnotations[0].description`.
- `services/relay/src/pipeline/extractors/visionOcr.test.ts`
  - Tests Vision OCR text extraction with an injected fake client.

### Files Modified

- `services/relay/package.json`
  - Added `@google-cloud/vision`.
  - Added `pdf-parse`.
- `pnpm-lock.yaml`
  - Updated after dependency installation.
- `services/relay/src/pipeline/extractors/pdfParse.ts`
  - Fixed exact optional property typing by omitting absent metadata keys.

### Commands Run

- `corepack pnpm install`
  - First run hit an interactive reinstall prompt.
- `$env:CI='true'; corepack pnpm install`
  - Timed out while recreating `node_modules`.
- `$env:CI='true'; corepack pnpm install`
  - Failed because CI mode used frozen lockfile and `services/relay/package.json` had changed.
- `corepack pnpm install --no-frozen-lockfile`
  - Failed under sandbox due npm registry `EACCES`.
- `corepack pnpm install --no-frozen-lockfile`
  - Re-run with escalated network permission.
  - Succeeded and updated `pnpm-lock.yaml`.
- `corepack pnpm --filter @narrio/relay typecheck`
  - First run failed on `exactOptionalPropertyTypes` in `pdfParse.ts`.
  - Passed after metadata construction fix.
- `corepack pnpm --filter @narrio/relay test`
  - Passed: 20 relay tests.
- `corepack pnpm typecheck`
  - Passed across all workspace packages.
- `corepack pnpm test`
  - Passed across all workspace packages.
- `corepack pnpm build`
  - Passed across all workspace packages.
- `Get-Date -Format "yyyy-MM-dd HH:mm:ss zzz"`
  - Captured this log timestamp.

### Verification

- Full workspace typecheck passed.
- Full workspace test passed:
  - `packages/shared`: 33 tests passed.
  - `services/relay`: 20 tests passed.
  - `functions`: 2 tests passed.
  - `apps/web`: no tests yet, exited code 0.
- Full workspace build passed.

### Notes

- The adapters are present but not yet connected to a live worker entry point that downloads a PDF from Storage and calls `runTrackBImport`.
- OCR still requires page-image inputs. Rendering PDF pages to images is the remaining practical piece before scanned PDFs are truly end-to-end.

## 2026-05-21 02:59:04 -07:00

### User Request

- Update `CODEXJOBS.md`.

### Current Pipeline State

- Phase 0a is complete:
  - Narrio Markdown parser/compiler exists under `packages/shared/src/nmd/`.
  - Shared NMD tests pass.
- Phase 0b is complete:
  - Standalone Enricher exists under `services/relay/src/pipeline/agents/`.
  - Vertex AI client exists under `services/relay/src/pipeline/llm/vertex.ts`.
  - Enricher tests pass.
- Phase 0c is partially complete:
  - Text-first PDF extraction boundary exists.
  - Google Vision OCR client boundary exists.
  - Normalization exists for whitespace, repeated headers/footers, page numbers, and hyphenated line breaks.
  - Track B orchestrator skeleton exists and runs extraction -> enrichment -> NMD assembly -> SSML compilation.
  - Firebase upload/job triggers exist:
    - `functions/src/triggers/onStoryUpload.ts`
    - `functions/src/triggers/onJobCreated.ts`

### Next Required Phase 0c Work

- Add PDF page-to-image rendering so scanned PDFs can feed actual page images into Vision OCR.
- Add a worker entry point that:
  - Reads an import job from Firestore.
  - Downloads the uploaded PDF from Firebase Storage.
  - Runs `runTrackBImport`.
  - Writes `.nmd`, compiled metadata, status events, and failure details back to Firestore/Storage.
- Add integration tests around the worker with injected Storage/Firestore/PDF/OCR/Enricher clients.

### Last Known Verification

- `corepack pnpm typecheck` passed.
- `corepack pnpm test` passed.
- `corepack pnpm build` passed.

### Notes

- No code changes were made in this entry besides updating this log.
- The live OCR path is not complete until page rendering and the worker are wired.

## 2026-05-21 06:35:56 -07:00

### User Request

- Finish Phase 0c by adding PDF page-to-image rendering, the worker entry point, and integration tests.
- Continue building the pipeline.

### Phase Implemented

- Phase 0c — completed.

### Files Added

- Page rendering boundary:
  - `services/relay/src/pipeline/extractors/pdfPageRenderer.ts`
  - `services/relay/src/pipeline/extractors/pdfPageRenderer.test.ts`
- Pipeline library surface so Functions can consume the relay pipeline:
  - `services/relay/src/pipeline/index.ts`
- Track B worker (Firebase Functions side):
  - `functions/src/workers/runImportJob.ts`
  - `functions/src/workers/firestoreJobStore.ts`
  - `functions/src/workers/firebaseFileStore.ts`
  - `functions/src/workers/runImportJob.test.ts`
- Firestore-triggered worker entry point:
  - `functions/src/triggers/runImportTrigger.ts`

### Files Modified

- `services/relay/src/pipeline/extractors/pdf.ts`
  - Added `pageRenderer` and `pageRenderOptions` to `ExtractPdfTextOptions`.
  - Added `resolveOcrPages` so OCR fallback now uses pre-rendered images OR auto-renders via an injected renderer.
  - Replaced the sparse-text error message with the renderer-aware wording.
- `services/relay/src/pipeline/extractors/pdf.test.ts`
  - Added a renderer-driven OCR test.
  - Added a missing-renderer error test.
- `tsconfig.base.json`
  - Added path mappings for `@narrio/relay/pipeline` and `@narrio/relay/pipeline/*`.
- `functions/vitest.config.ts`
  - Added vite `resolve.alias` for `@narrio/shared` and `@narrio/relay/pipeline` so tests resolve workspace source.
- `functions/src/index.ts`
  - Exported the new `runImportTrigger`.

### Renderer Behavior

- `createPdfJsPageRenderer` accepts injected `importPdfJs`, `createCanvasFactory`, and `encodeCanvas` so the renderer is fully unit-testable.
- Default DPI is 200 (PDF default is 72), which yields good OCR accuracy without exploding memory.
- The default canvas factory dynamically imports `@napi-rs/canvas` and converts to PNG via `encode("png")` or `toBuffer("image/png")`.
- The default pdfjs loader dynamically imports `pdfjs-dist/legacy/build/pdf.mjs` so the renderer module itself does not require pdfjs at compile time.
- `createUnavailablePdfPageRenderer` throws an actionable error for callers that have not configured a renderer.

### Worker Behavior

- `runImportJob` takes injected `JobStore`, `FileStore`, and pipeline clients.
- It only proceeds when the job is found and currently in `PENDING`; otherwise it returns a `FAILED` outcome without touching Firestore.
- It transitions the job through `PENDING -> EXTRACTING -> ENRICHING -> COMPILING -> DONE` and records every transition in the job's `events` subcollection.
- On any thrown error, it sets the job to `FAILED`, records a final `FAILED` event, and marks the error as recoverable if it is network/quota/timeout-shaped.
- It writes the final `.nmd` and compiled `.ssml` to `users/{uid}/generated/{jobId}.{nmd,ssml}` and stores those paths under `outputs` on the job document.
- The renderer/OCR/Enricher are all injectable so the worker is fully testable with no network or LLM access.

### Firestore Trigger

- `runImportTrigger` is `onDocumentWritten("generationJobs/{jobId}")` so it can both pick up new PENDING jobs and re-fire on a future status reset.
- It guards against re-entry: only runs when the new status is `PENDING` AND the previous status was NOT also `PENDING` (or when there is no previous snapshot).
- It wires the default Firestore `JobStore`, default Firebase Storage `FileStore`, and the real `createPdfParseTextParser` + `createGoogleVisionOcrClient` + `createPdfJsPageRenderer` adapters.
- `timeoutSeconds: 540` and `memory: "1GiB"` match the larger PDF parses that page rendering and OCR can drive.

### Test Coverage Added

- `pdfPageRenderer.test.ts`: 4 tests.
  - Unavailable renderer throws.
  - Pdfjs + canvas factory dispatch through injected modules.
  - First/last page bounds honored.
  - Pdfjs without `getDocument` throws.
- `pdf.test.ts`: 2 new tests (auto-render via renderer, hard error when neither pages nor renderer present).
- `runImportJob.test.ts`: 7 tests.
  - Text-PDF happy path with NMD/SSML upload assertions and event order.
  - OCR fallback path with a fake renderer + fake Vision client.
  - Missing job refuses (no Firestore writes).
  - Wrong-status job refuses.
  - Storage download failure sets FAILED + recoverable=true.
  - Enricher failure sets FAILED + recoverable=true.
  - Event order assertion for every status transition.

### Commands Run

- `corepack pnpm --filter @narrio/functions typecheck`
  - First run failed on `exactOptionalPropertyTypes` for `defaultSoundscape` and `preferences`, plus a deep `@narrio/relay/pipeline/extractors/ocr` import path.
  - Passed after collapsing to shallow `@narrio/relay/pipeline` exports and conditionally spreading optional fields.
- `corepack pnpm typecheck`
  - Passed across all 4 workspace packages.
- `corepack pnpm test`
  - Passed across all workspace packages.
- `corepack pnpm build`
  - Passed across all workspace packages.

### Verification

- Full workspace typecheck passed.
- Full workspace test passed:
  - `packages/shared`: 33 tests.
  - `services/relay`: 26 tests.
  - `functions`: 9 tests.
  - `apps/web`: no test files yet.
- Full workspace build passed.

### Phase 0c — Done

- Track B is end-to-end testable with injected clients.
- For deployment, `pdfjs-dist` and `@napi-rs/canvas` are intentionally NOT yet hard-pinned in `services/relay/package.json` — they are loaded dynamically. Add them to deps before first deploy.
- The relay's `pipeline/` directory is now consumable as a TS library via `@narrio/relay/pipeline` path mapping; Functions consumes it for the worker.
- Next phase: 0d (chat UI + Vertex AI Canvas pattern in `apps/web`).

## 2026-05-21 06:42:46 -07:00

### User Request

- Continue into Phase 0d — chat UI + Vertex AI Canvas pattern.

### Phase Implemented

- Phase 0d — backend orchestration complete; frontend scaffolded; Firebase client wiring deferred to next session.

### Files Added

- Relay chat orchestration:
  - `services/relay/src/pipeline/chat.ts`
  - `services/relay/src/pipeline/chat.test.ts`
- Firebase Functions callables:
  - `functions/src/api/createGenerationJob.ts`
  - `functions/src/api/sendChatTurn.ts`
- Frontend `/create` route:
  - `apps/web/src/routes/Create.tsx`
  - `apps/web/src/routes/Library.tsx`
  - `apps/web/src/routes/create.css`
  - `apps/web/src/components/create/ChatPane.tsx`
  - `apps/web/src/components/create/DocumentPane.tsx`
  - `apps/web/src/components/create/ImportDropZone.tsx`
  - `apps/web/src/components/create/ModeSwitcher.tsx`

### Files Modified

- `services/relay/src/pipeline/index.ts`
  - Added exports for `runChatTurn`, `parseChatResponse`, `ChatMessage`, `ChatTurnRequest`, `ChatTurnResult`, `RunChatTurnOptions`.
  - Added exports for `createVertexGeminiClient`, `VertexGeminiClient`, `VertexGeminiClientOptions`, `GeminiModel`.
- `functions/src/index.ts`
  - Exported `createGenerationJob` and `sendChatTurn`.
- `apps/web/src/App.tsx`
  - Replaced static nav scaffold with `react-router-dom` routes: `/`, `/create`, `/studio`, `/settings`.
  - Wired NavLink active state styling.
- `apps/web/src/main.tsx`
  - Wrapped App in `<BrowserRouter>`.
- `apps/web/src/styles/tokens.css`
  - (No edits this session. Existing token system reused by `create.css`.)

### Chat Orchestration Behavior

- `runChatTurn`:
  - Takes job state (history, draft, preferences) and user message; returns assistant reply + updated full document.
  - Calls the injected `PipelineLlmClient` (defaults to Vertex Gemini Pro at temperature 0.85, max 4096 tokens).
  - System prompt forbids Narrio Markdown directives at this stage — enrichment is the Enricher's job, not the chat agent's.
  - JSON-only model output with `{reply, document}` shape; falls back to raw text in `reply` if JSON parsing fails.
  - Preserves prior draft if model returns an empty document.
- `parseChatResponse` is exported separately for parsing JSON in fenced or unfenced form.

### Functions Callables

- `createGenerationJob`:
  - Auth-gated. Validates track; requires source for import; creates Firestore doc with status `PENDING`.
  - For generate jobs, optionally seeds the first user message into the `messages` subcollection.
- `sendChatTurn`:
  - Auth-gated and owner-gated.
  - Loads up to 100 prior messages, appends user message to Firestore, calls `runChatTurn`, appends assistant message, persists `draftDocument` on the job doc.
  - Refuses if the job is not `generate`.

### Frontend Scaffold

- `/create` route presents a mode toggle (Generate with AI / Import a file).
- Generate mode: two-pane Canvas layout — `ChatPane` on left (chat thread with placeholder responses), `DocumentPane` on right (Live draft with disabled Export `.md`, Export `.pdf`, Finalize buttons).
- Import mode: a single full-height drop zone (drag-over animation works locally).
- All styling under `apps/web/src/routes/create.css`; dark glass aesthetic; warm gold accents pulled from the token system.

### What is NOT yet wired

- The Frontend does NOT yet call `sendChatTurn` or `createGenerationJob`. Wiring requires:
  - Firebase web SDK init in `apps/web` (config, auth, callable client).
  - A `useGenerationChat` hook that creates a job on first user message, calls `sendChatTurn` on each turn, subscribes to the job's `messages` subcollection + `draftDocument` for live updates.
  - Loading and error UX.
- Streaming responses (recall.ai-style SSE / WS) are NOT implemented in this pass; current callable is request/response. Streaming can be added after the request/response loop is verified end-to-end.
- The Finalize button remains intentionally disabled until Phase 0e introduces the Structurer + Validator agents.

### Commands Run

- `corepack pnpm --filter @narrio/functions typecheck` — passed after fixing exact-optional-property issues.
- `corepack pnpm typecheck` — passed across all 4 packages.
- `corepack pnpm test` — passed:
  - `packages/shared`: 33 tests.
  - `services/relay`: 34 tests (added 8 chat tests).
  - `functions`: 9 tests.
  - `apps/web`: no tests yet.
- `corepack pnpm build` — passed across all 4 packages including the Vite production build.

### Verification

- Full workspace typecheck passed.
- Full workspace test passed: 76 tests across `packages/shared`, `services/relay`, `functions`.
- Full workspace build passed (web `dist/` produced 236 kB JS, 6 kB CSS).

### Next Phase

- Phase 0d frontend wiring (Firebase web SDK + callable + Firestore subscriptions + auth).
- Then Phase 0e: Structurer + Validator agents + full orchestrator FSM (`PENDING → STRUCTURING → VALIDATING → ENRICHING → ...`).

### Notes

- `apps/web` does not yet have a Firebase web SDK dependency declared in `package.json` — add `firebase` when wiring callables.
- `services/relay/src/pipeline/index.ts` is intentionally the only public surface from the relay's pipeline; do NOT import deeper paths from `functions` or other consumers.

## 2026-05-21 08:55:50 -07:00

### User Request

- Continue. Wire frontend to Firebase callables, then implement Phase 0e (Structurer + Validator + Track A orchestrator).

### Phases Implemented

- Phase 0d follow-up (frontend wiring) — complete.
- Phase 0e (Structurer + Validator + Track A orchestrator + Finalize callable) — complete.

### Files Added

- Frontend Firebase wiring:
  - `apps/web/src/services/firebase.ts`
  - `apps/web/src/services/generationApi.ts`
  - `apps/web/src/hooks/useGenerationChat.ts`
  - `apps/web/src/vite-env.d.ts`
- Phase 0e agents and tests:
  - `services/relay/src/pipeline/agents/structurer.ts`
  - `services/relay/src/pipeline/agents/structurer.test.ts`
  - `services/relay/src/pipeline/agents/validator.ts`
  - `services/relay/src/pipeline/agents/validator.test.ts`
- Finalize callable:
  - `functions/src/api/finalizeGenerationJob.ts`

### Files Modified

- `apps/web/package.json` — added `firebase` dependency.
- `apps/web/src/routes/Create.tsx` — wired `useGenerationChat` hook + Firebase status banner + finalize callback.
- `apps/web/src/components/create/ChatPane.tsx` — drives off `messages`, `status`, and `onSend` props from the hook.
- `apps/web/src/components/create/DocumentPane.tsx` — accepts `draftDocument`, `jobStatus`, `canFinalize`, `finalizing`, and `onFinalize`. Renders live job status string and toggles Finalize button.
- `apps/web/src/routes/create.css` — banner + pending message + status string + document prose styles.
- `services/relay/src/pipeline/orchestrator.ts` — added `runTrackAGenerate` plus `TrackAGenerateJob`, `RunTrackAGenerateOptions`, `RunTrackAGenerateResult`. Includes Structurer → Validator (approve/auto_fix/rerun) → Enricher → Compiler loop with `maxStructurerReruns` and NEEDS_REVIEW fallback. `enrichStructuredNmd` walks the parsed NMD chapter-by-chapter, enriches each prose block via the existing Enricher, and reassembles a final enriched NMD.
- `services/relay/src/pipeline/orchestrator.test.ts` — added 4 Track A tests (approve happy path, auto_fix path, rerun loop, NEEDS_REVIEW fallback).
- `services/relay/src/pipeline/index.ts` — exported Structurer, Validator, `runTrackAGenerate`, and their types.
- `functions/src/index.ts` — exported `finalizeGenerationJob`.

### Structurer Behavior

- Gemini Pro at temperature 0.55, 8k max tokens.
- Strict JSON output: `{nmd, warnings, detectedCharacters}`.
- Retries (default max 2) when:
  - JSON parsing fails.
  - The returned `nmd` does not parse via the Phase 0a `parseNmd`.
- No inline directives are produced — the Enricher adds those later.
- Returns metadata (`chapterCount`, `wordCount`, `detectedCharacters`).

### Validator Behavior

- Gemini Flash at temperature 0.1, 4k max tokens.
- Runs local structural + word-count checks first; short-circuits to `rerun_structurer` if the document is structurally broken (saves a remote call).
- Otherwise calls Gemini Flash; expects strict JSON with `{decision, fixedNmd?, rerunInstructions?, checks, issues}`.
- Falls back to `rerun_structurer` when:
  - JSON parsing fails.
  - `auto_fix.fixedNmd` is itself unparseable.
- Combines local + model issues in the final output.

### Track A Orchestrator Behavior

- FSM: `PENDING → STRUCTURING → VALIDATING → (loop) → ENRICHING → COMPILING → DONE` or `NEEDS_REVIEW`.
- Validator decision routing:
  - `approve` → proceeds.
  - `auto_fix` (with `fixedNmd`) → uses fixed NMD, proceeds.
  - `rerun_structurer` → calls Structurer again with prior reasoning, up to `maxStructurerReruns` (default 2).
- After max reruns without approval: marks the job `NEEDS_REVIEW`, still compiles the last attempt so the creator can inspect it, returns `needsReview: true`.
- Enrichment walks parsed chapters and prose blocks; each chunk is passed through the Enricher with per-chapter `mood/pace/ambient` context.
- All status transitions are emitted as `PipelineStatusEvent`s the worker layer can persist.

### Finalize Callable

- `finalizeGenerationJob` (auth + owner-gated, generate-only) loads:
  - The job doc (`draftDocument`, `preferences`).
  - Up to 200 prior messages from the `messages` subcollection.
- Concatenates draft + chat highlights into a single `rawNarrative` for the Structurer.
- Calls `runTrackAGenerate`, persists each pipeline event into the job's `events` subcollection, and writes back `structuredNmd`, `enrichedNmd`, `rerunCount`, final status, and `completedAt`.
- On exception, sets `status: FAILED` with `error.recoverable: true` and surfaces an `HttpsError(internal)`.

### Frontend Wiring

- `useGenerationChat` now also subscribes to job status, exposes `finalize()`, and tracks a `finalizing` state.
- Demo mode (no `VITE_FIREBASE_API_KEY`) still works: chat is local-only with a placeholder reply.
- Configured mode: sign-in (anonymous) → `createGenerationJob` on first message → `sendChatTurn` each turn → live Firestore subscription to messages + draftDocument + status → `Finalize` button enabled when there is a draft and the chat is idle.
- DocumentPane shows live job status (`structuring…`, `validating…`, `enriching…`, etc.) and disables exports until status is DONE.

### Commands Run

- `corepack pnpm install --no-frozen-lockfile` — added 48 packages for the Firebase web SDK.
- `corepack pnpm --filter @narrio/relay typecheck` — passed.
- `corepack pnpm --filter @narrio/relay test` — passed (52 relay tests).
- `corepack pnpm typecheck` — passed across all 4 packages.
- `corepack pnpm test` — passed across all packages.
- `corepack pnpm build` — passed across all 4 packages.

### Verification

- Full workspace typecheck passed.
- Full workspace test passed:
  - `packages/shared`: 33 tests.
  - `services/relay`: 52 tests (added 7 structurer + 7 validator + 4 Track A orchestrator).
  - `functions`: 9 tests.
  - `apps/web`: no test files yet.
- Full workspace build passed.

### Phase 0e — Done. Phase 0f planning notes

- Retry policy is in place but only at the agent level. Phase 0f should add:
  - Centralized retry+backoff helper (`services/relay/src/pipeline/retry.ts`).
  - Per-user `budgetGuard.ts` enforced before each agent call.
  - Failure-mode fixtures + integration tests for incoherent input, Vertex 429, OCR low-confidence, mid-job budget overrun, Enricher prose drift.
- After 0f: 0g (PDF + MD export via Functions + Puppeteer/jsPDF), then 0h (parser handoff to the main Library).

### Notes

- The `runTrackAGenerate` rerun loop deliberately re-uses the same Structurer prompt arguments; the model gets the chat draft fresh each time. A future refinement could thread the validator's `rerunInstructions` into the Structurer prompt as additional context for sharper retries — currently it relies on temperature variance only.
- Bundle size warning (`706 kB` of JS post-minification) is expected from the Firebase web SDK. Code-split with dynamic imports in a future polish pass; not a Phase 0 blocker.

