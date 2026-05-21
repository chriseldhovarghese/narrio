# Narrio — MVP Roadmap & Future Scalability

> Four weeks to a product a child can actually use. Then we stop, watch a child use it, and rewrite what was wrong.

---

## Operating principle

Build the **interruption loop first**. Everything else (library, import, settings) is dressing on a working magical moment. A founding engineer who builds the upload flow before the orb is solving the wrong problem.

## Vertical-slice ordering

Each week ends with something demonstrable end-to-end, not a layer completed across a horizontal stripe.

---

## Week 1 — Foundations & a hardcoded story narrating

**Goal at end of week**: paste a paragraph into a dev panel, hear it narrated, see captions sync, no interruption yet.

| Day | Deliverable |
|---|---|
| 1 | Monorepo scaffold (`apps/web`, `services/relay`, `functions/`, `packages/shared`). pnpm workspaces. Tailwind tokens + recall.ai aesthetic ported. |
| 1 | Firebase project setup. Emulator suite running locally. Anonymous auth in web. |
| 2 | Relay scaffold: WS server, session keying, structured logging. Health check. Dockerfile. |
| 2 | Shared types in `packages/shared` for Story / Chunk / PlaybackState. |
| 3 | ElevenLabs streaming TTS integration in relay as the primary narration path. `narration.request` event → relay opens ElevenLabs WS → forwards PCM frames + word timestamps to client. |
| 3 | OpenAI TTS fallback path (`audio.speech.create` streaming) for narration only. |
| 4 | Client audio scheduler (`apps/web/src/audio/scheduler.ts`). AudioContext, chunk scheduling, no interruption yet. Reuses the pattern from `recall.ai/hooks/useRealtimeSocket.ts:41`. |
| 4 | Dev panel route (`/dev`) with a textarea + "narrate" button. |
| 5 | Caption strip component with word-timestamp-driven sentence highlighting. |
| 5 | First-pass narration orb (CSS gradient + Framer Motion). State-color mapping, amplitude-driven scale via RMS. |

**Demo at end of week 1**: paste "It was a dark and stormy night..." into `/dev`, press button, hear narration with the orb pulsing and captions flowing.

---

## Week 2 — The interruption loop

**Goal at end of week**: while the paragraph is narrating, say "wait, who's there?" and have the story respond contextually, then resume.

| Day | Deliverable |
|---|---|
| 1 | Mic capture pipeline (`apps/web/src/audio/vad.ts`) — port from recall.ai with 24kHz PCM, RMS-based VAD. |
| 1 | Gain-node ducking helper (`apps/web/src/audio/ducking.ts`). Two gain nodes: one for narration, one for conversation, sharing one AudioContext. |
| 2 | Playback FSM (`apps/web/src/hooks/usePlaybackFsm.ts`). Exhaustive transition table from `ARCHITECTURE.md §4`. Unit tests for every transition. |
| 2 | Relay: open OpenAI Realtime WS on `LISTENING` event. Pipe client mic frames into it. |
| 3 | Relay context injection: for now, inject a hardcoded "you are reading this paragraph: ..." into the session.update. Real retrieval comes next week. |
| 3 | Wire response.audio.delta from gpt-realtime through scheduler on the conversation gain node. |
| 4 | Resume logic: 400ms held pause + sentence rewind. Re-trigger `narration.request` from `currentSentenceIdx - 1`. |
| 4 | End-to-end timing measurement. Log: VAD-trigger → first-listening-audio, child-stops → first-response-audio, response-end → first-resumed-narration. Compare against `ARCHITECTURE.md §3` budget. |
| 5 | Tighten thresholds (VAD sensitivity, silence duration, duck depth) by running through the loop ~50 times. This is feel-tuning, not engineering. |

**Demo at end of week 2**: the magical moment is real. The story narrates, child interrupts, story replies, story resumes. The whole thing is hardcoded — no story upload yet, no real library.

---

## Week 3 — Real stories

**Goal at end of week**: upload an EPUB, see it appear in a library, open it, the full week 2 loop works on the real book with character-aware responses.

| Day | Deliverable |
|---|---|
| 1 | Firebase Storage upload from web. Storage trigger function (`onStoryUpload`). |
| 1 | EPUB parser (`functions/src/parser/epub.ts`) producing normalized chapters. |
| 2 | TXT parser. Chunking (`parser/chunk.ts`) with sentence segmentation via `Intl.Segmenter`. |
| 2 | Embeddings batch (`parser/embed.ts`). Firestore batched writes. Story status transitions. |
| 3 | Character extraction (`parser/characters.ts`). Per-chapter LLM call with strict JSON schema. Alias-aware chunk tagging. |
| 3 | Library screen (`/`). Glass cards, parse-progress shimmer, cover thumbnails. |
| 4 | Import screen (`/import`). Whole-page drop target. Progress reflected on library card. |
| 4 | Reader screen wiring: load story → relay session.resume → first chunk narrates → next-chunk prefetch when 2/3 through current. |
| 5 | Real context retrieval in relay (`services/relay/src/context/retrieve.ts`). Neighbor chunks + top-2 semantic + character cards. Inject into Realtime session.update on every interruption. |
| 5 | Character voice hints injected into Realtime instructions. Test with a book the team has read; verify responses stay in-world. |

**Demo at end of week 3**: a parent uploads *Where the Wild Things Are*, hands the tablet to a child, the child asks "where's Max going?" mid-narration, and the story replies as if Max himself were narrating.

The Library and Studio are wired: upload happens in `/studio`, parsing runs end-to-end with the multi-phase **PREPARING** panel and live log feed driven by the `parseEvents` subcollection. In Phase 1a, books auto-shelve to the Library on parse completion — no manual finalize step yet.

---

## Week 4 — Reader layout, scroll-to-seek, mobile, beta

**Goal at end of week**: the 75/25 Reader layout with scroll-to-seek lands; beta deployed; three test families using it nightly.

| Day | Deliverable |
|---|---|
| 1 | Orb upgrade to WebGL shader (three.js). Smooth noise field, proper color blending, 60fps on iPad. |
| 1 | Reader 75/25 desktop layout — transcript surface, right column with orb + voice modulation panel (Phase 1a panel is read-only, reflects defaults). |
| 2 | Scroll-to-seek implementation: `IntersectionObserver`, 1200ms grace timer, audio scheduler `seek()` method, `narration.cancel` relay event. End-to-end seek latency < 500ms. |
| 2 | Mobile Reader: orb pins top-right, voice options as bottom sheet, transcript fills viewport, scroll-to-seek works on touch. |
| 3 | Ambient particle system (`AmbientParticles.tsx`). Cheap, GPU-friendly. Sleep timer (auto-pause after 20/30/45 min). |
| 3 | Mobile polish: wake lock, touch targets, portrait/landscape orb positioning, iOS audio unlock on first tap. |
| 4 | Error states with story-voice language. "I lost my place — let me start this chapter over." No red toasts. |
| 4 | Deploy to `narrio-beta.web.app`. Relay to Cloud Run with min-instances=1. Functions production. |
| 5 | Three beta families given accounts. Parent-friendly onboarding (one screen, two sentences, then auth). |
| 5 | Watch a child use it. Take notes. Do not fix anything during the session. Ship hotfixes the next morning. |

---

## Phase 1b — Studio creator workspace (weeks 5–6)

**Goal**: the Studio Detail page becomes a real creator workspace. Per-book voice, modulation, soundscape, preview, and a manual finalize step.

| Day | Deliverable |
|---|---|
| W5 D1 | `Story.voiceConfig` field + Firestore migration for existing stories (default from `UserProfile.voicePreference`). |
| W5 D1 | `<NarratorVoicePanel>` UI in Studio Detail with three preset ElevenLabs voices. |
| W5 D2 | Voice preview pipeline: relay endpoint `preview.generate(voiceId, sampleText)` → cached opus blob keyed by `(voiceId, hash(sampleText))`. Used by both voice picker and the standalone preview panel. |
| W5 D3 | Modulation controls: pace slider, mood dropdown, soundscape picker. All persist to `voiceConfig`. |
| W5 D3 | Reader's voice modulation panel becomes interactive (no longer read-only). Changes take effect at the next chunk boundary. |
| W5 D4 | Soundscape playback: separate gain node at -18dB, ducks alongside narration during interruption. Audio assets in `gs://narrio-public/soundscapes/`. |
| W5 D5 | `<PreviewPanel>` in Studio Detail: pick a chapter, hear the first 30s with current voice config. |
| W6 D1 | Manual `add to library` finalize button. `Story.shelved` is no longer auto-flipped on parse completion. |
| W6 D2 | Drafts rail in Studio Index for parsed-but-not-finalized books. |
| W6 D3 | Studio polish: long-press delete, error retry on failed phases, parse cancellation. |
| W6 D4-5 | Internal testing & UX iteration on the creator flow. |

---

## Definition of done for the MVP

A child between 5 and 9 years old can, unprompted by an adult after the initial setup:

1. Pick a book from the library.
2. Hear the book read aloud with synced captions.
3. Interrupt the story with a question and get a contextual, in-character reply.
4. Hear the story resume one sentence earlier without thinking about it.
5. Fall asleep with the sleep timer auto-pausing.

If any of these five fail in user testing, we do not ship to general beta. We fix and re-test.

---

## What we are NOT building in Phase 1

Listed here because every engineer will be tempted by at least one:

- Multi-child profiles
- Parent dashboard / reading reports
- AI illustrations per chunk
- Pre-rendered TTS cache (cost optimization)
- DRM-protected EPUBs
- iOS / Android native apps (PWA install is enough)
- Web sockets over HTTP/3 / WebTransport
- Custom voice cloning ("read in mom's voice")
- Collaborative bedtime mode (parent on phone, child on tablet)
- Language support beyond English

These are all real future features. None of them earn their place yet.

---

## Phase 2 scalability notes

For when "what about scale?" becomes a real question, not a hypothetical.

### 2.1 TTS cost is the first wall

ElevenLabs at ~$0.18 / 1000 characters. A 200-page novel ≈ 250,000 characters ≈ $45 per full narration. At 1000 reads/month per book × 100 books, that's a five-figure monthly TTS bill.

**Mitigation**: pre-render and cache. Once a chunk is narrated by a specific voice, store the opus-encoded audio at `users/{uid}/tts-cache/{storyId}/{chunkId}-{voiceId}.opus`. On next playback, stream from Storage instead of regenerating. This is essentially free at the CDN edge. Estimated 70–85% cost reduction.

Trigger for building this: monthly TTS bill exceeds $1k.

### 2.2 Embedding storage becomes awkward at 10k stories

Per-chunk embeddings on Firestore documents work fine to ~1M chunks. Beyond that, the relay's in-memory cosine search per session starts taking >50ms, and Firestore reads-per-session become non-trivial.

**Mitigation**: migrate embeddings to Postgres + pgvector. Keep chunk text in Firestore. The relay queries pgvector for top-K, hydrates from Firestore. Add a Redis cache for character memory.

Trigger: relay context-retrieve latency > 50ms p95.

### 2.3 Relay needs sticky sessions before scaling horizontally

Cloud Run distributes WS connections across instances by load. If a client reconnects mid-session, it may hit a different instance with no warm cache.

**Mitigation**: use a Cloud Run `session affinity` cookie (released GA in 2024), or move to Cloud Run jobs with explicit session-to-instance pinning via a Redis index.

Trigger: > 50 concurrent active sessions per instance.

### 2.4 Parser timeouts on large books

Functions v2 has a 60-minute timeout but realistically we want < 90s parses. War-and-peace-scale books (>3MB EPUB text) can blow this.

**Mitigation**: split parsing into a Cloud Tasks fan-out. Each chapter parsed by a separate Function invocation; final assembly in a coordinator function. Saves cold-start cost and parallelizes the embedding calls.

Trigger: any production parse exceeds 60s.

### 2.5 Internationalization

When we add languages, embeddings need to switch to a multilingual model (`text-embedding-3-large` or a multilingual variant). Sentence segmentation already handles non-English via `Intl.Segmenter` with proper locale tags. Character extraction prompt needs language-aware variants.

ElevenLabs supports 29 languages. The Realtime API is currently English-strong; for other languages we may need to wait or use a hybrid (Whisper input → text LLM → ElevenLabs streaming TTS) with worse interruption latency.

### 2.6 The eventual move off Firestore

Firestore is wonderful for MVP and painful at scale (no joins, expensive reads). The migration path:
- Chunks + embeddings → Postgres.
- Stories metadata → Postgres.
- Sessions + turns → Postgres for queryability.
- Storage (raw EPUBs, TTS cache) → stays in GCS/Firebase Storage.
- Auth → stays Firebase Auth.

Plan for this when monthly Firestore bill exceeds the equivalent Cloud SQL instance ($150/mo). Not before.

---

## What success looks like at the end of Phase 1

Not metrics. A scene:

> A six-year-old asks a question mid-story. The story answers. The child laughs. The story keeps reading. The child does not look at the screen.

If we build that, the metrics will follow. If we don't, no metric matters.
