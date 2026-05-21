# Narrio — Technical Architecture

> The realtime path is the product. Everything else exists to serve it.

---

## 1. Project structure

```
narrio/
├── apps/
│   └── web/                       Vite + React 19 + TS + Tailwind
│       ├── src/
│       │   ├── routes/            Library, Import, Reader, Settings
│       │   ├── components/        Orb, CaptionStrip, ImportDrop, GlassCard
│       │   ├── hooks/             useNarrationSession, useRealtimeSocket,
│       │   │                       usePlaybackFsm, useStory
│       │   ├── stores/            playbackStore, storyStore (zustand)
│       │   ├── audio/             scheduler.ts, ducking.ts, vad.ts
│       │   ├── services/          firebase.ts, api.ts
│       │   └── styles/            tokens.css, prose.css
│       └── index.html
│
├── services/
│   └── relay/                     Node + ws. Runs on Cloud Run.
│       ├── src/
│       │   ├── server.ts          ws upgrade, session keying
│       │   ├── narrationChannel.ts  TTS provider → client
│       │   ├── realtimeChannel.ts   Client ↔ OpenAI Realtime API
│       │   ├── orchestrator.ts    Routes duck/respond/resume events
│       │   ├── providers/
│       │   │   ├── elevenlabs.ts  Streaming TTS, word timestamps
│       │   │   └── openaiTts.ts   Fallback streaming TTS
│       │   └── context/
│       │       ├── retrieve.ts    Pulls neighbor chunks + top-K embeddings
│       │       └── characterMemory.ts
│       └── Dockerfile
│
├── functions/                     Firebase Functions v2
│   └── src/
│       ├── api/                   HTTPS callable functions
│       │   ├── createStory.ts
│       │   ├── createSession.ts
│       │   └── deleteStory.ts
│       ├── triggers/
│       │   └── onStoryUpload.ts   Storage trigger → parser
│       ├── parser/
│       │   ├── epub.ts            EPUB → chapters/paragraphs/sentences
│       │   ├── txt.ts             Plain text → same shape
│       │   ├── chunk.ts           Chunking strategy
│       │   ├── characters.ts      NER over chunks
│       │   └── embed.ts           OpenAI embeddings, batched
│       └── index.ts
│
├── packages/
│   └── shared/                    Single source of TS types
│       └── src/
│           ├── story.ts           Story, Chapter, Chunk, Sentence
│           ├── playback.ts        PlaybackState, FsmEvent
│           ├── realtime.ts        Relay protocol (client ↔ relay)
│           └── index.ts
│
├── infra/
│   ├── firebase.json
│   ├── firestore.rules
│   ├── firestore.indexes.json
│   └── storage.rules
│
├── docs/                          You are here.
├── .env.example
├── pnpm-workspace.yaml
└── package.json
```

**Why a workspace, not a monorepo tool like Turbo?** Three packages, one consumer. `pnpm-workspace.yaml` is enough. Add Turbo when build times exceed 30s.

---

## 2.0 Provider roles

- Narration uses ElevenLabs as the primary TTS provider.
- OpenAI TTS stays as the fallback narration path.
- OpenAI Realtime handles the interruption / response loop.
- Vertex AI runs the story pipeline agents.

---

## 2. The realtime audio flow

The single most important diagram in the project. Everything else is plumbing.

```
                                            ┌───────────────────┐
   1. Child opens Reader →    play()  ──▶  │ playbackStore     │  state: NARRATING
                                            └───────────────────┘
                                                      │
                                                      ▼
                              ┌──────────────────────────────────────────────┐
                              │  WS frame {type: "narration.request",        │
   2. Web → Relay              │            chunkId, sentenceIdx, voiceId}    │
                              └──────────────────────────────────────────────┘
                                                      │
                                                      ▼
   3. Relay opens TTS WS, streams PCM frames back to client (word timestamps inline)
                                                      │
                                                      ▼
   4. Client audio/scheduler.ts schedules buffers on a single AudioContext (24kHz),
      advancing playStartTime so chunks concatenate seamlessly.
                                                      │
                                                      ▼
   5. CaptionStrip subscribes to word timestamps and renders the current sentence.

   ─────────── meanwhile, the mic pipeline runs in parallel ──────────────────

   6. audio/vad.ts (lightweight RMS + zero-cross) watches input.
      Threshold: speech > 200ms while NARRATING fires onChildSpeaking()

                                                      │
                                                      ▼
   7. usePlaybackFsm transitions:           NARRATING ──▶ DUCKING (200ms gain ramp)
                                                      │
                                                      ▼
   8. ducking.ts applies a GainNode ramp:   1.0 → 0.15 over 200ms (a-weighted),
      narration audio continues at low volume — never fully muted, never cut.
                                                      │
                                                      ▼
   9. WS frame {type: "narration.pause"} sent to relay; relay holds the TTS buffer.

                                                      │
                                                      ▼
   10. State: LISTENING. UI: orb shifts to soft white, slow pulse.
       Client opens a *second* WS stream to relay's Realtime channel.
                                                      │
                                                      ▼
   11. Mic frames now also flow to the Realtime channel (24kHz PCM, base64 framing).
       OpenAI gpt-realtime sees:
         - System prompt with character voice + current chunk ±2 paragraphs
         - The child's audio
                                                      │
                                                      ▼
   12. Server VAD detects end-of-speech (600ms silence). State: RESPONDING.
       Orb shifts to warm blue.
                                                      │
                                                      ▼
   13. gpt-realtime streams audio response. Scheduler routes it to the SAME
       AudioContext (different gain node, full volume).
                                                      │
                                                      ▼
   14. response.audio.done event. State: RESUMING.
                                                      │
                                                      ▼
   15. 400ms held pause (intentional emotional beat).
       Compute resume target:  newSentenceIdx = max(0, lastSentenceIdx - 1)
                                                      │
                                                      ▼
   16. State: NARRATING. Send {type: "narration.request", chunkId, sentenceIdx}
       again, this time with the rewound index. Gain ramps 0.15 → 1.0 over 300ms.
       The story continues, one sentence earlier, as if it never stopped.
```

### Why these specific numbers

- **200ms duck ramp**: Imperceptible as a cut, audible as a "the story is listening" cue.
- **300ms speech threshold for VAD**: Filters out coughs, page turns, parent comments.
- **600ms silence to end speech**: Matches OpenAI server VAD default. Children pause mid-sentence often; shorter = false cutoffs.
- **400ms held pause before resume**: A breath. Without it, the resume feels robotic.
- **−1 sentence rewind**: Validated in audiobook UX studies. Resuming from the exact interrupt point feels disorienting; rewinding a full paragraph feels patronizing. One sentence is the bedtime sweet spot.
- **1200ms scroll-stop grace** (for scroll-to-seek, see FRONTEND.md §2.4): long enough that glancing back at a previous sentence with the eyes doesn't commit to a seek, short enough that intentional seeks don't feel laggy.

### Seek protocol (scroll-to-seek and tap-to-seek)

When the FSM produces `SEEK_TO_SENTENCE(chunkId, sentenceIdx)`:

1. **Client** dispatches `narration.cancel` over the relay's narration channel. The relay closes the current TTS provider stream and discards any in-flight frames.
2. **Client** discards all buffered AudioBufferSourceNodes scheduled for the future on the narration gain node. This is done by tracking active sources in a `Set` and calling `stop()` on each.
3. **Client** updates `playbackStore.currentChunkId` and `playbackStore.currentSentenceIdx`.
4. **Client** dispatches `narration.request { chunkId, sentenceIdx }`. The relay opens a new TTS stream starting from `chunk.sentences[sentenceIdx].charStart`.
5. **Client** ramps narration gain 0.05 → 1.0 over 300ms as the first audio frame is scheduled.
6. The transcript surface re-centers on the new current sentence with a 200ms smooth scroll.

End-to-end seek latency target: **< 500ms** from `SEEK_TO_SENTENCE` event to first audio sample. TTS providers' time-to-first-audio is the dominant factor (150-300ms for ElevenLabs streaming).

A seek issued during `RESPONDING` or `LISTENING` is queued (`pendingSeek` in playbackStore) and applied on the transition to `RESUMING`. We do not seek during an interruption.

---

## 3. Latency budget

End-to-end target from **child stops speaking** → **story replies with first audio sample**: **< 900ms**.

| Stage | Budget | Source |
|---|---|---|
| Server VAD silence detection | 600ms | OpenAI default; non-negotiable |
| Relay → OpenAI Realtime input ack | < 50ms | us-central1 → us-central1 |
| Realtime first audio token (TTFT) | 150–250ms | Measured on gpt-realtime |
| Relay → Client frame | < 30ms | WS, same region |
| Client decode + schedule | < 20ms | AudioContext, pre-warmed |
| **Total realistic floor** | **~850ms** | |

If we exceed 900ms in practice, we cut silence_duration to 500ms and accept slightly more false cutoffs — better than dead air.

Narration TTFT (separate budget, target **< 400ms** from `narration.request` to first audio):
- ElevenLabs streaming WS: 150–300ms measured. Acceptable.
- OpenAI `gpt-4o-mini-tts` streaming: 250–500ms. Fallback only.

---

## 4. The playback finite state machine

A single FSM in `apps/web/src/hooks/usePlaybackFsm.ts`. All transitions are pure functions; side effects (gain ramps, WS sends) happen in a separate effect layer.

```
States:
  IDLE              No story loaded.
  LOADING_STORY     Story selected, first chunk fetching/embedding-checking.
  READY             First chunk available. Awaiting play().
  NARRATING         TTS streaming, mic VAD armed.
  DUCKING           Gain ramping down; relay pausing TTS.
  LISTENING         Realtime channel active, mic streaming to gpt-realtime.
  RESPONDING        gpt-realtime streaming response audio.
  RESUMING          400ms pause + rewind computed.
  PAUSED            User-initiated pause; gain at 0, VAD disarmed.
  SCRUBBING         User is scrolling the transcript; gain at 0.05; VAD disarmed.
  COMPLETE          End of story reached.
  ERROR             Recoverable failure surfaced to user.

Events:
  STORY_SELECTED, FIRST_CHUNK_READY, PLAY, PAUSE,
  CHILD_SPEECH_DETECTED, CHILD_SPEECH_ENDED, RESPONSE_AUDIO_DONE,
  CHUNK_DONE, NEXT_CHUNK_READY,
  SCROLL_STARTED, SCROLL_STOPPED, SEEK_TO_SENTENCE,
  ERROR, RECOVER, EXIT
```

Transition table is exhaustive (no implicit transitions). See `packages/shared/src/playback.ts` for the typed definition once code lands.

**Pause vs. interrupt vs. scrub** — three different events with three different states:

- `PAUSE` (user tap on pause control) → `PAUSED`. Gain held at 0. VAD disarmed. Tap play to resume.
- `CHILD_SPEECH_DETECTED` (VAD) → `DUCKING`. Gain ramps 1.0 → 0.15. VAD stays armed.
- `SCROLL_STARTED` (transcript scroll) → `SCRUBBING`. Gain ramps 1.0 → 0.05. VAD disarmed (we are not in conversation).

`SCRUBBING` resolves via either:
- `SEEK_TO_SENTENCE` (user tapped a sentence, or the 1200ms grace expired with a new target) → schedules a seek; transitions back to `NARRATING`.
- `SCROLL_STOPPED` with target === playback anchor (user scrolled back to current) → just un-ducks; back to `NARRATING` without a seek.

`LISTENING` and `RESPONDING` are mutually exclusive with `SCRUBBING` — the transcript is non-scrollable during interruption. This is enforced in the controller, not just the FSM.

---

## 5. Service responsibilities

### 5.1 `apps/web`

Owns: rendering, audio playback, mic capture, VAD, the FSM.
Does not own: TTS provider selection, context retrieval, character memory.

The client should not know which TTS provider is in use. The relay decides.

### 5.2 `services/relay`

Owns: provider abstraction, context assembly per turn, Realtime API session lifecycle.
A relay session is keyed by `{userId, storyId, sessionId}`. Each session holds:
- Narration channel state (current chunk, sentence cursor, TTS provider handle)
- Realtime channel state (open/closed, last response_id, accumulated character memory)
- Context cache (current chunk + ±2 neighbors, pinned for fast turnaround)

Why one process per session and not two: an interruption needs to *atomically* pause narration and open the Realtime channel with the right context. Two processes need coordination; one process just does it.

Relay is stateful but recoverable: on reconnect, client sends `{type: "session.resume", sessionId, lastSentenceIdx}` and the relay rebuilds from Firestore in < 200ms.

### 5.3 `functions/` (Firebase Functions)

Owns: persistent CRUD, parsing pipeline, embeddings.
Stateless. Three callable endpoints + one Storage trigger. Does not handle audio.

### 5.4 Why not put parsing in the relay

Parsing a 50MB EPUB takes 10–30 seconds and 200–500MB RAM. The relay is sized for low-CPU long-lived WS; a parse job would starve concurrent sessions. Firebase Functions scale per-invocation and have generous memory ceilings, so parsing belongs there.

---

## 6. State management strategy

Two zustand stores in `apps/web/src/stores/`:

```ts
// playbackStore — the FSM and audio state
{
  fsmState: PlaybackState
  storyId: string | null
  sessionId: string | null
  currentChunkId: string | null
  currentSentenceIdx: number
  isMicMuted: boolean
  volume: number             // 0..1
  captionText: string        // current sentence being voiced
}

// storyStore — content cache, library
{
  stories: Record<StoryId, Story>          // metadata only
  chunksByStory: Record<StoryId, Chunk[]>  // hydrated on selection, evicted on switch
  importStatus: ImportStatus | null
}
```

No React Context for these — Context causes the whole reader to re-render on every word-timestamp tick. Zustand selectors keep the orb subscribed to amplitude, the caption strip subscribed to `captionText`, and the FSM badge subscribed to `fsmState`. Surgical updates only.

Firestore listeners feed `storyStore`; WS events feed `playbackStore`. The two stores never call each other directly; the FSM hook is the bridge.

---

## 7. Failure modes & recovery

| Failure | Behavior |
|---|---|
| WS disconnect mid-narration | Local audio continues playing buffered audio; client auto-reconnects (3s backoff). On reconnect, send `session.resume` with last sentence idx. Worst case: 1–2s of dead air at end of buffer. |
| TTS provider error | Relay fails over to OpenAI TTS within the same session. Caption strip shows nothing different to the child. |
| Realtime API timeout during conversation | Relay sends `{type: "fallback_response", text: "I didn't quite catch that — let's keep reading."}` to OpenAI TTS, plays it, transitions to RESUMING. Child never sees an error toast. |
| Mic permission denied | UI surfaces a single calm prompt: "Narrio needs to hear you to listen back." No retry loops, no scary modal. |
| Embedding generation fails during parse | Story remains in `parsing` state; retry happens on next access. Reader is blocked behind a "still preparing" shimmer (no error). |

The product rule: a child should never see a stack trace, a 500, or the word "error" written in red. All failure surfaces are dressed in the story's voice.
