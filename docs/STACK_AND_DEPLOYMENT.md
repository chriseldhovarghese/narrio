# Narrio — Stack, Environment & Deployment

> Boring, well-understood pieces. Adventure lives in the audio path, not the stack.

---

## 1. Recommended libraries (locked-in for MVP)

### Frontend (`apps/web`)

| Concern | Library | Why |
|---|---|---|
| Runtime | React 19 | Concurrent rendering, transitions API for orb state changes |
| Bundler | Vite 6 | Fast HMR, proven by recall.ai's existing setup |
| Language | TypeScript 5.8 | Shared types via `packages/shared` |
| Styling | Tailwind CSS | Match recall.ai conventions; tokens in CSS vars |
| Motion | Framer Motion 12 | Spring-free configs; declarative state transitions |
| State | Zustand 5 | Selector-based subscriptions (orb needs amplitude updates without re-rendering chrome) |
| Routing | react-router-dom 7 | Same as recall.ai |
| 3D / Orb | three.js 0.183 | WebGL shaders for the orb (already in recall.ai) |
| Audio (mic / playback) | Web Audio API (no library) | AudioContext + ScriptProcessorNode pattern proven in `useRealtimeSocket.ts` |
| Icons | lucide-react | Minimal, monoline, fits aesthetic |
| Class merging | clsx + tailwind-merge | Same as recall.ai |

Deliberately **not** included:
- A form library (we have ~3 inputs total).
- A toast library (one calm bottom-center notifier, hand-rolled, ~40 lines).
- A virtualized list (libraries with 100 stories don't need it).
- A query library like React Query (Firestore listeners + zustand cover all needs).

### Backend services

| Service | Stack |
|---|---|
| `services/relay` | Node 20, `ws`, `dotenv`, `openai` SDK (embeddings + Realtime helpers), Vertex AI REST client for agents |
| `functions/` | Firebase Functions v2 on Node 20, `firebase-admin`, `firebase-functions`, `openai`, `epub2` |
| TTS | ElevenLabs HTTP API (`text-to-speech` / `text-to-dialogue`) only; generation fails if ElevenLabs config is missing |
| Agent backend | Vertex AI Gemini via REST (Structurer / Validator / Enricher) |
| Parsing | `epub2`, `htmlparser2`, `chardet` |
| Sentence segmentation | `Intl.Segmenter` (built-in, no library) |
| Embeddings | `openai` SDK with `text-embedding-3-small` |

### Data layer

| Concern | Service |
|---|---|
| Database | Firestore (native mode, multi-region nam5) |
| Object storage | Firebase Storage (default bucket) |
| Auth | Firebase Auth (anonymous + Google sign-in for MVP) |
| Secrets | Google Secret Manager via `defineSecret` in Functions v2 |

### Explicitly deferred to Phase 2

- Postgres / pgvector
- Redis (no current use case beyond presence, which Firestore covers)
- Pinecone / Weaviate / Chroma (in-memory cosine on a 500-vector set is fine)
- A separate analytics warehouse (BigQuery export from Firestore handles this when needed)

---

## 2. Environment variables

Single `.env.example` at the repo root documents every key. Per-service `.env` files in `services/relay/.env`, `apps/web/.env.local`, `functions/.env` for local dev.

```ini
# ───────────────────────── Provider keys ─────────────────────────
OPENAI_API_KEY=                       # Realtime + embeddings
ELEVENLABS_API_KEY=                   # Primary TTS provider
ELEVENLABS_VOICE_ID_DEFAULT=          # The default narrator voice id
ELEVENLABS_MODEL_ID=eleven_v3         # TTS model
ELEVENLABS_OUTPUT_FORMAT=mp3_44100_128
ELEVENLABS_TTS_MODE=auto              # auto | speech | dialogue
ELEVENLABS_VOICE_MAP_JSON=            # Optional JSON: {"Ember":"voice_id"}
ELEVENLABS_CHARACTER_VOICE_ALIASES=   # Optional comma order for character voices: Bella,Roger,Sarah

# ───────────────────────── Firebase (web) ────────────────────────
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_APP_ID=

# ───────────────────────── Relay ─────────────────────────────────
RELAY_PORT=5050
RELAY_ALLOWED_ORIGINS=http://localhost:5173,https://narrio.app
RELAY_LOG_LEVEL=info

# ───────────────────────── Frontend service URLs ─────────────────
VITE_RELAY_URL_DEV=ws://localhost:5050
VITE_RELAY_URL_PROD=wss://narrio-relay-xxx.run.app
VITE_FUNCTIONS_REGION=us-central1
VERTEX_AI_PROJECT_ID=
VERTEX_AI_LOCATION=us-central1
VERTEX_AI_ACCESS_TOKEN=
```

In production, secrets are **never** in `.env`. They live in:
- Google Secret Manager, mounted into Cloud Run via `--set-secrets` (relay).
- Functions `defineSecret('OPENAI_API_KEY')` (functions).
- Firebase Hosting build-time env injection (web; only `VITE_*` Firebase config is public-safe).

---

## 3. Local development setup

Goal: one command, fully local. No staging dependencies for everyday work.

```bash
# One-time
pnpm install
firebase login
firebase use --add narrio-dev

# Boot the whole stack locally
pnpm dev
```

`pnpm dev` is wired in the root `package.json` to run three processes concurrently (`concurrently` or `npm-run-all`):

```
┌───────────────────────────────────────────────────────────────────┐
│  pnpm dev                                                          │
│   ├─ firebase emulators:start --only auth,firestore,storage,functions
│   │                              Auth:9099  Firestore:8080  Storage:9199
│   ├─ pnpm --filter @narrio/relay dev   (tsx watch, port 5050)
│   └─ pnpm --filter @narrio/web dev      (vite, port 5173)
└───────────────────────────────────────────────────────────────────┘
```

The web app's Firebase SDK detects `localhost` and points at emulators automatically (see `apps/web/src/services/firebase.ts`).

Real OpenAI / ElevenLabs / Vertex AI credentials are still used in local dev (the relay calls real providers). This is intentional — mocking TTS hides latency bugs.

**A junior engineer should be able to clone the repo, run `pnpm install && pnpm dev`, paste in their API keys, and hear a narrated paragraph within 10 minutes.** That's the bar.

---

## 4. Deployment topology

```
                          ┌───────────────────────────────┐
                          │  Firebase Hosting             │
                          │  apps/web build artifact      │ ◀── narrio.app
                          └──────────────┬────────────────┘
                                         │
                       HTTPS ─────────────┼──────────── WSS
                                         │
                                         ▼
        ┌──────────────────────────┐     ┌─────────────────────────┐
        │  Firebase Functions v2   │     │  Cloud Run              │
        │  region: us-central1     │     │  service: narrio-relay  │
        │  • createStory           │     │  region: us-central1    │
        │  • createSession         │     │  min instances: 1       │
        │  • onStoryUpload         │     │  CPU: 1, mem: 1Gi       │
        └──────────┬───────────────┘     │  concurrency: 80        │
                   │                      └────────┬────────────────┘
                   ▼                               │
        ┌──────────────────────┐                  │
        │  Firestore (nam5)    │ ◀────────────────┘  (relay reads chunk
        │  Storage             │                      embeddings at session
        └──────────────────────┘                      start)
```

**Why Cloud Run for the relay**:
- Firebase Functions v2 has a 60-minute max execution time per invocation but is optimized for short-lived HTTPS, not long-lived WebSockets.
- Cloud Run supports up to 60-minute WS connections natively, autoscales, and bills per CPU-second.

**Min instance = 1**: avoids cold starts. A child opening the reader cannot wait 2s for the relay to wake up. At ~$25/mo for an always-on `n1-standard-1` equivalent, this is the highest-leverage dollar in the stack.

**Region**: us-central1 across everything. Cross-region adds 30–80ms per hop, which we cannot afford in the realtime path. When we go international, we add regional relays and route by user locale.

---

## 5. CI/CD

For MVP, manual deploys. Two scripts in root `package.json`:

```json
{
  "scripts": {
    "deploy:web": "pnpm --filter @narrio/web build && firebase deploy --only hosting",
    "deploy:functions": "firebase deploy --only functions",
    "deploy:relay": "gcloud run deploy narrio-relay --source services/relay --region us-central1 --allow-unauthenticated --min-instances 1"
  }
}
```

Once we have > 1 contributor, add a GitHub Actions workflow:
- On PR: typecheck + parser unit tests
- On merge to `main`: build & deploy web to a preview channel
- On tag `v*`: deploy all three to production

No CI for the relay realtime path — manual smoke test (reader screen, narrate a paragraph, interrupt) is faster and catches what unit tests can't.

---

## 6. Observability

Bare minimum for MVP:

- **Functions logs**: Firebase Console (free, sufficient for parsing pipeline debug).
- **Relay logs**: Cloud Run logs explorer. Structured JSON logs (`pino`) with `sessionId`, `event`, `latencyMs`.
- **Client errors**: `console.error` + a single `services/analytics.ts` that batches errors to a Firestore `errors` collection (no third-party). Phase 2: Sentry.

Key relay metrics we log per session (we look at these every week):
- TTS time-to-first-audio
- Interruption end-to-end latency (child stops speaking → first response audio)
- Realtime API connection establishment time
- ElevenLabs render error rate and provider latency

We do **not** log audio. Ever. Children's voices are never persisted beyond the Realtime API's session.

---

## 7. Security & privacy posture

For a children's product, this is not optional.

- **No PII in logs.** UIDs are hashed before logging. Child names (if entered) never appear in logs.
- **No audio retention.** The Realtime API processes audio in-flight only; we do not save mic input to Storage or Firestore.
- **Transcripts**: stored only if parent enables "review what my child asked" in settings. Default: off.
- **Storage rules** enforce ownership and a 100MB upload cap (see `DATA_MODEL.md §5`).
- **CORS** on relay restricts origins to known web app URLs.
- **Anonymous auth** is the default to minimize data collection; we prompt to upgrade only when the user wants to save their library across devices.

A privacy review is required before any feature that stores child speech to disk. Treat that as a hard gate.
