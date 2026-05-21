# Narrio

> Stories that listen back.

Narrio is a voice-first storytelling platform for children. A child opens a book, the story begins to read itself in a warm voice, and at any moment they can interrupt — to ask a question, name a feeling, repeat a line — and the story responds in character. Then, without ceremony, the narration resumes from a sentence earlier so they never lose their place.

The product is not a chatbot that reads books. The book itself is alive.

---

## MVP scope

Phased delivery, because a 4-week MVP that ships beats a 10-week MVP that drifts.

**Phase 1a (weeks 1–4) — the realtime magic**
1. **Import** an EPUB or `.txt` file via the Studio.
2. **Parse** it through a 4-phase background pipeline (extract → chunk → characters → embed) with a live-log progress UI.
3. **Narrate** it with ElevenLabs as the primary TTS path, OpenAI TTS as fallback, and OpenAI Realtime for interruption handling on a 75/25 Reader layout with a big-typography transcript.
4. **Interrupt** mid-narration; have a brief conversational exchange in the story's context through the Realtime channel.
5. **Resume** narration one sentence earlier with no perceptible seam.
6. **Scroll to seek** anywhere in the transcript; auto-resume after a 1200ms grace.

**Phase 1b (weeks 5–6) — the Studio creator workspace**
7. Per-book narrator voice selection with preview.
8. Per-book pace, mood, and ambient soundscape.
9. Manual `add to library` finalize step with a drafts area for parsed-but-unsent books.

**Phase 2 (later)** — character voice assignment, voice cloning, chapter editing, TTS caching, internationalization.

---

## Architecture at a glance

```
┌────────────────────────────────────────────────────────────────────┐
│  apps/web                Vite + React 19 + TS + Tailwind           │
│  ├─ Library              Netflix-style rails of ready stories      │
│  ├─ Studio               Workshop: in-progress + draft books       │
│  ├─ Story Map            Chapter constellation per book            │
│  └─ Reader               Transcript + orb + voice modulation       │
└────────────────────────────────────────────────────────────────────┘
              │  WSS (audio frames, control events, seek/cancel)
              ▼
┌────────────────────────────────────────────────────────────────────┐
│  services/relay          Node + ws, Cloud Run                       │
│  ├─ Narration channel    TTS provider → client (with seek/cancel)   │
│  ├─ Realtime channel     OpenAI gpt-realtime ↔ client               │
│  └─ Playback FSM proxy   Orchestrates duck → respond → resume       │
└────────────────────────────────────────────────────────────────────┘
              │  HTTPS                       │  WSS
              ▼                              ▼
┌─────────────────────────┐    ┌─────────────────────────────┐
│ services/api (Functions)│    │ ElevenLabs narration        │
│ ├─ Story CRUD           │    │ OpenAI TTS fallback         │
│ ├─ Parser (4-phase)     │    │ OpenAI Realtime API         │
│ └─ Embeddings           │    │ Vertex AI agents            │
└─────────────────────────┘
              │
              ▼
┌────────────────────────────────────────────────────────────────────┐
│  Firestore  +  Firebase Storage                                     │
│  └─ parseEvents subcollection feeds Studio's live log               │
└────────────────────────────────────────────────────────────────────┘
```

Three deployable units. No Kafka, no Postgres, no Pinecone in Phase 1.

---

## Documentation map

| Document | What it covers |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Services, realtime audio flow, playback state machine, project structure |
| [docs/DATA_MODEL.md](docs/DATA_MODEL.md) | Firestore collections, shared TS types, security rules |
| [docs/PIPELINES.md](docs/PIPELINES.md) | EPUB/TXT parsing, chunking, embeddings, context retrieval |
| [docs/STORY_PIPELINE.md](docs/STORY_PIPELINE.md) | Agentic story pipeline: Narrio Markdown spec, Structurer/Validator/Enricher agents, orchestrator |
| [docs/STORY_PIPELINE_IMPLEMENTATION.md](docs/STORY_PIPELINE_IMPLEMENTATION.md) | Phase 0a–0h build order for the pipeline, before Phase 1a starts |
| [docs/FRONTEND.md](docs/FRONTEND.md) | Screens (Library rails, Studio, Story Map, Reader 75/25), scroll-to-seek, components, the narration orb |
| [docs/STACK_AND_DEPLOYMENT.md](docs/STACK_AND_DEPLOYMENT.md) | Libraries, environment variables, deployment, local dev |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Week-by-week MVP plan, Phase 2 scalability notes |

---

## Provider split

- Narration: ElevenLabs primary, OpenAI TTS fallback.
- Interruption loop: OpenAI Realtime.
- Agent backend: Vertex AI.

---

## Design principles

These exist to be referenced when a code change feels off.

1. **Latency is the product.** A 400ms gap between a child speaking and the story acknowledging them breaks the spell. Every architectural choice is judged against the round-trip budget in [ARCHITECTURE.md §3](docs/ARCHITECTURE.md#3-latency-budget).
2. **Narration and conversation are separate paths.** Conflating them yields a chatbot that reads aloud. They share the AudioContext, nothing else.
3. **The book is the source of truth.** Character names, plot points, who said what — never hallucinated, always retrieved from the parsed chunk graph.
4. **Visual minimalism.** The transcript is the hero. The orb and voice controls live alongside but never above it. Bedtime is dark; the screen is not a dashboard.
5. **No premature scaling.** Firestore + a single Cloud Run relay handles the first 10k stories. We move to Postgres + pgvector when the read patterns demand it, not before.
