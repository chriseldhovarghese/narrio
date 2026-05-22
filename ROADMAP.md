# Narrio Roadmap

> **Active focus: backend pipelines first, UI second.**
> Order: **Phase 0 finishing → Phase 1 Import pipeline → Phase 2 Journey/Card pipeline → Phase 3 Library UI → Phase 4 Journey UI → Phase 5 Module Playback Pipeline (75/25, realtime orb, two-agent illusion)**.
> Concierge / Dashboard / Sessions UI come after the core data + playback loop is solid.
> Current checkpoint (2026-05-21): Phase 2 backend is smoke-proven with live Firebase + Gemini TTS, and Phase 3 Library UI is implemented at `/library`. Next focus: Phase 4 Journey UI.

---

## North Star — The Endstate

A user opens Narrio. They see a **Netflix-style dashboard** with rec rows ("Continue listening", "Because you liked…", "New in Bedtime") and a chat input as the hero.

They type *"Make me a story about a robot who learns to bake, but research how real ovens work so the science is right."*

The **Concierge** classifies the intent and calls `deep_research(query: "how ovens work")` — that tool orchestrates `web_search` + `web_fetch` + organizes findings into a structured brief, then hands the brief to the **Create pipeline** (Structurer → Validator → Enricher → Compiler) which produces a finalized NMD.

Finalized NMD flows into the **Modular Pipeline**: sliced into ~3-minute modules, each with a name, recap/outro bridges, and pre-rendered TTS. A library card with auto-generated cover art animates into the library. The Concierge says *"Your story is ready — play now?"*

The user clicks the card → **Journey UI** opens: a visual story map with modules on a timeline, mood colours, character chips. They tap play. The **Realtime GA** layer streams the first module while the next 2 pre-render (sliding-window N=3). Mid-narration the user says *"regenerate that last bit with a dramatic voice"* — the realtime agent calls `regenerate_module(id, voice: "dramatic")` and re-streams it instantly.

**Every pipeline is an agent. Every action is a tool. Long books never break.**

---

## Architectural Layers

```
┌─────────────────────────────────────────────────┐
│  UI Shell                                       │
│  Sidebar: Dashboard · Library · Search · Sessions│
│  Chat input persistent across screens           │
├─────────────────────────────────────────────────┤
│  Concierge Agent (Gemini, function-calling)     │
│    ↓ A2A invocation                             │
├─────────────────────────────────────────────────┤
│  Subagent Pipelines (each implements Agent)     │
│   • Create     (Track A: chat → NMD)            │
│   • Import     (Track B: file → NMD)            │
│   • Research   (web search + fetch + organize)  │
│   • Retrieval  (library search + recommend)     │
│   • Modular    (NMD → modules → renderable)     │
│   • Playback   (realtime GA + TTS regen tools)  │
├─────────────────────────────────────────────────┤
│  Data: Firestore                                │
│   stories, modules, sessions, jobs, events      │
├─────────────────────────────────────────────────┤
│  Storage: cover art, rendered audio, sources    │
└─────────────────────────────────────────────────┘
```

**A2A protocol (every agent, even hardcoded ones):**
```ts
interface Agent {
  name: string;
  describe(): { capabilities, inputSchema, outputSchema };
  invoke(input, ctx): AsyncIterable<AgentEvent>;
}
```

Hardcoded pipelines wrap deterministic logic in this shape — **$0 LLM cost, same routing surface**. The Concierge is usually the only LLM call per turn.

---

## Phase 0 — Foundation (finishing)
- **0f** Retry mechanics, budget guards, failure-mode tests
- **0g** PDF + Markdown export from finalized NMD
- **0h** Hand-off compiled NMD → playable Story doc (overlaps with Phase A)

---

# Priority Phases (build these in order)

> **The strategy: get the data flowing end-to-end through every pipeline before building any UI to display it. Create and Import both produce the same finalized NMD; the Journey/Card pipeline is the single backend that turns that NMD into a Library card + playable modules + pre-rendered TTS.**

## Phase 1 — Import Pipeline (operational end-to-end)
*Track B code exists but needs reliable end-to-end execution. Make it actually work in production.*

- **1.1** Confirm Storage upload → `runImportTrigger` fires reliably
- **1.2** Extraction path:
  - PDF (text-layer) ✓
  - PDF (image / OCR fallback)
  - EPUB
  - TXT
- **1.3** Per-stage event emission to `generationJobs/{id}/events` subcollection
- **1.4** Error capture + retry envelope on each stage
- **1.5** Final write: job FINALIZED with full enriched NMD on the doc
- **1.6** Tests: one happy-path file per format end-to-end
- **1.7** Idempotency: re-running on same source produces same NMD (deterministic hashing)

✓ **Done when:** Upload PDF/EPUB/TXT → job runs through extraction → enrichment → compilation → FINALIZED with NMD persisted.

---

## Phase 2 — Journey/Card Pipeline (unified post-finalize backend)
*Both Create and Import terminate at finalized NMD with status FINALIZED. This pipeline takes that NMD and produces everything needed for a playable story: card data, modules, bridges, SSML, pre-rendered audio. **No UI here yet — just the data.***

### 2.1 — Trigger
- **2.1a** Firestore trigger on `generationJobs/{id}` where `status: FINALIZED` and `storyId` absent
- **2.1b** Idempotency guard (already-modularized jobs short-circuit)

### 2.2 — Story doc creation (the "card" data)
- **2.2a** `createStoryFromJob(jobId)` factory:
  - Reads job's enriched NMD
  - Extracts title, synopsis, mood, tags from NMD frontmatter
  - Generates cover (default gradient + initial for v1)
  - Estimates duration from word count
  - Persists `stories/{id}` doc with `status: MODULARIZING`
- **2.2b** Update job: `storyId` populated, link established
- **2.2c** Mark session COMPLETED (if linked)

### 2.3 — Modularizer agent
- **2.3a** Gemini call: slice NMD into ~3-min audio units by scene/beat boundaries
- **2.3b** Each module: `name`, `summary`, `mood`, `characters`, `startNmdIndex`, `endNmdIndex`, `order`
- **2.3c** Persist to `stories/{id}/modules/{moduleId}`
- **2.3d** Update story: `moduleCount` populated

### 2.4 — Bridge writer agent ("story for the story")
- **2.4a** Per module: generate intro recap + outro transition narration
- **2.4b** Persist as `module.bridges = { intro, outro }`
- **2.4c** Bridges respect global story continuity (previous-module summaries fed as context)

### 2.5 — TTS formatter
- **2.5a** Compose final script per module: `intro + body + outro`
- **2.5b** Convert NMD inline directives → SSML (`<voice>`, `<prosody>`, `<break>`)
- **2.5c** Cache compiled SSML on module doc as `ssmlScript`

### 2.6 — TTS rendering (actual audio production)
- **2.6a** TTS API call (Gemini speech / ElevenLabs — provider TBD, see Open Decisions)
- **2.6b** Audio uploaded to Storage at `audio/{storyId}/{moduleId}.mp3`
- **2.6c** Audio hash + duration stored on module doc
- **2.6d** Module flips `status: PENDING → RENDERING → READY`
- **2.6e** Failure → STALE with error captured + retry

### 2.7 — Sliding-window pre-render (the long-book fix)
- **2.7a** Initial bootstrap: render first **N=3** modules in parallel on story creation
- **2.7b** Subsequent modules stay PENDING (lazy)
- **2.7c** On playback progress event → trigger render of module(N+1) when listener reaches module(N-1)
- **2.7d** Always cap concurrent renders at 3 (bounded cost regardless of book length)
- **2.7e** "Regenerate" path: setting module status to STALE re-triggers render

### 2.8 — Story status finalization
- **2.8a** Story flips to `status: READY` when first 3 modules are READY
- **2.8b** Future modules render on-demand from playback progress
- **2.8c** Emit `story.ready` event (Library UI subscribes later in Phase 3)

### 2.9 — Wire from both inputs
- **2.9a** Create pipeline: existing `finalizeGenerationJob` → sets FINALIZED → triggers Phase 2
- **2.9b** Import pipeline: `runImportTrigger` finishes → sets FINALIZED → triggers Phase 2
- **2.9c** One pipeline, two upstream sources, identical downstream contract

✓ **Done when:** Any FINALIZED job (from Create or Import) ends up as a `stories/{id}` doc + a populated `modules/` subcollection + first 3 modules have ready audio URLs — **all without any UI changes.**

---

## Phase 3 — Library UI
*Now that the data flows end-to-end, surface it.*

- **3.1** `stories/{id}` security rules + indexes (sort by `lastPlayedAt`, `createdAt`)
- **3.2** Library page with Netflix-style rows:
  - "Recently created"
  - "Continue listening"
  - "All stories"
  - "Drafts" (FINALIZED but MODULARIZING)
- **3.3** Story card component (cover, title, duration, status badge, hover preview)
- **3.4** Live subscription → cards animate in as stories finalize
- **3.5** "Pop-in" animation on new card (soft glow ~5s)
- **3.6** Toast/snackbar after finalize: *"Your story is in the library →"*
- **3.7** Empty state CTA → Create
- **3.8** Story detail page (synopsis, module count, play CTA, source badge)

✓ **Done when:** A finalized story appears as a card in the library with the glow animation.

---

## Phase 4 — Journey UI (per-story visual map)
*The visual layer over the modules data already produced in Phase 2. This is the "table of contents" of a story.*

- **4.1** Open story → fetch modules subcollection
- **4.2** Horizontal scrollable timeline of modules
- **4.3** Mood colour bars, character chips, duration labels, order numbers
- **4.4** Click a module → enters Module Playback (Phase 5)
- **4.5** "Currently playing" highlight, progress overlay
- **4.6** Module status indicators (PENDING grey, RENDERING spinner, READY playable, STALE retry)
- **4.7** Resume CTA → opens last-played module at last position

✓ **Done when:** Click a story card → see modules timeline → tap a module → routed to Module Playback view.

---

## Phase 5 — Module Playback Pipeline (the runtime, with realtime conversational layer)

*Each module output from the Journey/Card pipeline (Phase 2) flows into this **runtime pipeline**. The realtime AI shares the same module data and has tools to rewrite content and re-render TTS on the fly — so it **feels like two agents** (a narrator + a conversational assistant) but is really one realtime agent that can edit + re-narrate.*

### 5.1 — Layout: 75/25 split
- **75% main area:**
  - Module title + chapter context
  - **Realtime orb** (visual state machine: `idle / listening / thinking / speaking`)
  - **Scrollable transcription panel** — current sentence highlighted, word-level timing sync, tap-to-seek
  - Module progress overlay + mood colour wash
- **25% right rail:**
  - Chat input (typed alternative to voice)
  - Realtime agent messages + status pills ("rewriting paragraph 3…", "regenerating with dramatic voice…")
  - Module nav (prev / next / outline)
- Player controls bar (play / pause / scrub / voice picker / pace slider / regenerate)

### 5.2 — Audio playback runtime
- Stream `module.audioUrl` from Storage
- Word-level timing metadata (from Phase 2.6 TTS response) drives transcription highlight
- Tap sentence in transcription → seek
- Pause/resume coordinated with realtime layer (mic stays open during playback)

### 5.3 — Realtime AI session (Gemini / GA Realtime)
- Open one realtime session per module open
- Mic stream → realtime AI (transcription + interrupt detection)
- Two operating modes within one session:
  - **Playback mode** — narration plays, mic listening for interrupts only
  - **Conversation mode** — narration paused, AI engaged, voice modulation visible
- Mode flips on detected interrupt (e.g. user speaks while narration runs)

### 5.4 — Realtime agent tools (function-calling)
The realtime AI gets these tools so it can manipulate the module on the fly:

| Tool | Purpose |
|---|---|
| `pause_narration()` | Pause audio, enter conversation mode |
| `resume_narration(fromTimestamp?)` | Resume playback |
| `seek_to(timestamp)` | Jump within current module |
| `next_module()` / `previous_module()` | Module nav |
| `inject_aside(text, voice?)` | TTS-narrate a one-off explanation without modifying module (cheap, fast) |
| `rewrite_module_body(moduleId, instruction)` | Edit the NMD body → re-runs Phase 2.4 (bridges) + 2.5 (SSML) for affected paragraphs |
| `regenerate_tts(moduleId, voice?, pace?, style?)` | Re-renders audio for the module — flips `status: STALE` → triggers Phase 2.6 |
| `regenerate_paragraph(moduleId, paragraphId, instruction)` | Surgical edit + partial re-render (cheaper than whole module) |
| `answer_inline(question, answer)` | Voice answer without touching module |

### 5.5 — Voice modulation
- Voice picker (preset voices + user favourites)
- Pace slider (0.7x–1.5x)
- Emotion / style dial (dramatic, calm, playful, ominous)
- "Live preview" — short sample before commit
- Commit → `regenerate_tts` with new params

### 5.6 — Transcription panel (the always-visible scrollback)
- Scrollable text rendering of `module.ssmlScript` (stripped of SSML tags)
- Current sentence highlighted via word-timing sync
- Tap sentence → `seek_to` that timestamp
- After conversation-mode aside: aside text shown inline in muted style, distinct from canonical narration
- "Show changes" toggle: highlights paragraphs that were rewritten this session

### 5.7 — The two-agent illusion (the design pattern)

What the user perceives:
> A narrator is reading me a story. I can talk to a separate assistant who answers questions and can ask the narrator to change things.

What is actually happening:
> One realtime agent owns the playback loop. When the user interrupts, the agent pauses TTS, responds in voice, and optionally calls `rewrite_module_body` or `regenerate_tts`. The "narrator" never has agency — it's just queued audio from a function the realtime agent controls.

**Why this matters:**
- One session = one auth context, one bill-able stream
- Tool-call latency is hidden behind the orb's "thinking" state
- Rewrite + regen happen between sentences, so resumption feels natural
- No race condition between two agents fighting over the audio channel

### 5.8 — Cost discipline
- `inject_aside` is the cheap default — no module rewrite, just a one-off TTS line
- `rewrite_module_body` only fires when user explicitly asks for narrative change
- `regenerate_tts` only fires when voice/pace/style changes are requested
- Sliding-window pre-render (Phase 2.7) keeps cost bounded even when user races ahead
- Realtime session has a hard timeout (e.g. 30 min) — auto-reconnect on next interaction

### 5.9 — Wire-in from Phase 2
- Module data (NMD body, SSML, audio URL, bridges) comes pre-baked from Phase 2
- Realtime layer reads it on open, listens for changes (Firestore subscription)
- When realtime AI mutates → it calls back into Phase 2 functions (modularizer rewrite / TTS regen) → the module doc updates → realtime layer reacts to the change and seamlessly swaps audio

### 5.10 — Failure modes
- Audio fails to load → realtime AI narrates "give me a moment" → triggers regen
- TTS regen takes >5s → orb shows "thinking", aside narration fills the gap
- Mic permission denied → degrades to typed-input-only mode (25% rail still active)
- Realtime session disconnect → reconnect transparently, resume from last sentence

✓ **Done when:** Open a module → narration plays from 75% panel with live transcription → orb pulses → user interrupts with voice → narration pauses → realtime AI responds → user says *"make the dragon nicer"* → orb thinks → narration resumes a few seconds later with rewritten content + new TTS. Whole flow feels like one cohesive narrator-companion experience.

---

# Later Phases (after the core loop ships)

## Phase E — Sessions UI (sidebar chat threads)
- **E1** `sessions/{id}` schema (uid, title, status, jobId?, storyId?, lastMessageAt)
- **E2** Sidebar Sessions list (ACTIVE + recent), ChatGPT-style
- **E3** Click session → resume that chat thread
- **E4** Auto-title from first user message
- **E5** **Session ends only when linked story is FINALIZED + uploaded to library**
- **E6** Concierge redirects to library, card pops up, glow animation
- **E7** "Session complete" inline card → CTA to journey UI

## Phase F — Concierge + A2A Registry
- **F1** Define A2A `Agent` protocol (TS interface + event stream shape)
- **F2** Register existing pipelines (Create, Import, Modular, Playback) as agents
- **F3** Concierge: Gemini function-calling loop, registry exposed as tools
- **F4** Intent classifier → tool selection
- **F5** Tools:
  - `library_search(query, filters)`
  - `library_list_recent(limit)`
  - `library_list_continue(uid)`
  - `start_create_pipeline(prompt, context?)`
  - `start_import_pipeline(source)`
  - `deep_research(topic)` — orchestrates `web_search` + `web_fetch` + organize → brief → hand off to Create
  - `web_search(query)` (Brave / Tavily / Google CSE)
  - `web_fetch(url)`
  - `play_story(storyId)`
  - `resume_session(sessionId)`
- **F6** Hardcoded subagents stay hardcoded — Concierge is the only LLM
- **F7** Inline rendering in chat thread (search results, library cards, progress, drop zones)
- **F8** Cost guard: Concierge loop capped at 5 turns per user message

## Phase G — Dashboard (Netflix discovery)
- **G1** Pre-pulled rec rows (suggested, recently interacted, trending)
- **G2** Hero with chat input + welcome state
- **G3** Simple rec engine first (tag-based), embedding-based later
- **G4** Card hover preview (synopsis, cover, duration)
- **G5** Chat-first transition: typing in hero pushes into Sessions / Concierge

## Phase H — Search
- **H1** Library full-text (title, synopsis, character names)
- **H2** Module-level semantic search (embed each module summary)
- **H3** Filter UI (mood, genre, duration, age range)

## Phase I — Multi-modal Front Agent
- **I1** Text input ✓ (already)
- **I2** Image input → Vision OCR + multimodal Gemini → story seed
- **I3** Voice note → GA realtime transcribe → text seed
- **I4** Long-doc / PDF paste → routes to Import pipeline
- **I5** URL paste → `web_fetch` → routes to `deep_research`

## Phase J — Productionization
- **J1** Per-user budget guards + spend dashboards
- **J2** Cleanup jobs (orphan files, abandoned drafts, stale modules)
- **J3** Observability (structured logs, Sentry, GCP monitoring)
- **J4** Mobile-responsive + PWA install
- **J5** Landing page, pricing tiers, Stripe billing
- **J6** Email/Google sign-in (upgrade from anonymous)
- **J7** Sharing (public story links, embeds, remix)
- **J8** Custom voices (ElevenLabs / Cartesia)
- **J9** Parent-child profiles, age gating, content filters

---

## Key Data Models

### `stories/{storyId}`
```ts
{
  uid: string;
  title: string;
  synopsis: string;
  coverImageUrl: string;
  tags: string[];
  mood: string;
  ageRange: string;
  status: "DRAFT" | "MODULARIZING" | "READY" | "ARCHIVED";
  source: "create" | "import";
  jobId: string;                // back-ref to generationJob
  finalNmd: string;
  estimatedDurationSeconds: number;
  moduleCount: number;
  progress?: { moduleId: string; positionSec: number };
  lastPlayedAt?: Timestamp;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}
```

### `stories/{storyId}/modules/{moduleId}`
```ts
{
  order: number;
  name: string;
  summary: string;
  mood: string;
  characters: string[];
  startNmdIndex: number;
  endNmdIndex: number;
  bridges: { intro: string; outro: string };
  ssmlScript: string;
  audioUrl?: string;
  audioHash?: string;            // re-render trigger
  status: "PENDING" | "RENDERING" | "READY" | "STALE";
  renderedAt?: Timestamp;
}
```

### `sessions/{sessionId}`
```ts
{
  uid: string;
  title: string;                 // auto from first message
  status: "ACTIVE" | "COMPLETED" | "ABANDONED";
  jobId?: string;
  storyId?: string;              // populated when finalized
  createdAt: Timestamp;
  lastMessageAt: Timestamp;
}
```

---

## Cross-cutting Concerns

### Cost safety (sliding window everywhere)
- Modularizer never renders > **N=3** modules ahead
- Concierge function-calling loop capped at **5 turns** per user message
- Every agent invocation has a token budget guard
- Long imports chunked page-by-page, never all-at-once

### Failure modes
- Each agent emits `AgentEvent` stream: `progress / result / error / retry`
- Idempotent steps retry automatically
- Module audio is always re-renderable: STALE flag triggers re-render, never breaks playback
- Long-book safety: if module N fails, playback waits and retries — earlier modules unaffected

### Cover art
- Phase A: gradient + title initial (no LLM cost)
- Phase C+ optional: Imagen-generated cover from title + synopsis
- Phase J: user upload + AI variants

### A2A as the cost lever
- Hardcoded subagents = $0 LLM
- Concierge function-calling = one LLM call per user turn
- Total per simple turn ("play the dragon story"): ~$0.0005
- Total per complex turn ("research and write a story about X"): ~$0.05–$0.20

---

## Open Decisions
- Cover art provider — Imagen 3 vs DALL-E vs stub for v1?
- Realtime regeneration — re-render whole module or splice diff?
- Module duration target — 3min default, configurable per story?
- Web search provider — Brave / Tavily / Google CSE?
- TTS provider — Gemini speech / ElevenLabs / Cartesia?
- A2A transport — in-process function call or Pub/Sub for fanout?

---

## Working Order (this week / next)
**Backend-first. UI gets built only once every pipeline produces real data.**

1. **Phase 0 finishing (0f, 0g, 0h)** — retry + budget guards + exports for the Create pipeline
2. **Phase 1.1–1.7** — Import pipeline operational end-to-end (every format finalized to NMD)
3. **Phase 2.1–2.9** — Journey/Card pipeline (the unified post-finalize backend):
   - Story doc creation (2.2)
   - Modularizer (2.3)
   - Bridge writer (2.4)
   - TTS formatter (2.5)
   - TTS rendering (2.6)
   - Sliding-window pre-render N=3 (2.7)
   - Wired from both Create and Import (2.9)
4. **Phase 3** — Library UI (Netflix-style rows, animated cards from live `stories` data)
5. **Phase 4** — Journey UI (modules timeline — story's table of contents)
6. **Phase 5** — Module Playback Pipeline (75/25 layout, realtime orb, scrollable transcription, realtime AI with `rewrite_module_body` + `regenerate_tts` + `inject_aside` tools — the two-agent illusion runtime)

**Smoke test after Phase 2:** seed a finalized job manually → verify `stories/{id}` doc appears + modules subcollection populates + first 3 modules have audio URLs in Storage. No UI yet — pure data verification.

Then re-evaluate: is the core loop solid? If yes, proceed to Phases E–J in order. If not, stabilize before adding the agentic front.
