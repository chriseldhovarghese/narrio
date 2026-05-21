# Narrio — Data Model

> Firestore-native. Everything is scoped under `users/{uid}/` so security rules collapse to one line.

---

## 1. Collection layout

```
users/{uid}                                       Profile, preferences
  └─ stories/{storyId}                            Story metadata + status + voiceConfig
      ├─ chunks/{chunkId}                         Parsed text + character refs
      │   └─ (no subcollections — chunk is a leaf)
      ├─ characters/{characterId}                 Extracted characters
      ├─ parseEvents/{eventId}                    Live log entries (Studio UI feed)
      └─ sessions/{sessionId}                     A playback session
          └─ turns/{turnId}                       Conversational interruptions
```

Why nest under `users/{uid}`: a single security rule (`request.auth.uid == uid`) governs everything. No per-document `ownerId` field, no missed indexes. The trade-off is no cross-user analytics by collection group — fine for Phase 1.

---

## 2. TypeScript types (lives in `packages/shared/src/story.ts`)

```ts
// ─── User ──────────────────────────────────────────────────────────────────

export interface UserProfile {
  uid: string;
  displayName: string;
  childAgeYears?: number;        // Optional. Tunes vocabulary & complexity hints.
  voicePreference: VoiceId;      // ElevenLabs voice id, see VOICES constant
  narrationSpeed: number;        // 0.85..1.15, default 1.0
  ambientSoundscape: AmbientId | null;
  createdAt: Timestamp;
}

// ─── Story ─────────────────────────────────────────────────────────────────

export interface Story {
  id: string;
  uid: string;
  title: string;
  author: string | null;
  coverPath: string | null;      // Storage path; resolved client-side
  sourceFormat: 'epub' | 'txt';
  sourcePath: string;            // Storage path to the original file
  status: StoryStatus;
  shelved: boolean;              // true → appears in Library; false → in Studio
  parseProgress: ParseProgress;  // Multi-phase progress; see below
  totalChunks: number;
  totalChapters: number;
  totalDurationSec: number | null;  // Estimated narration length at 1.0x
  createdAt: Timestamp;
  parsedAt: Timestamp | null;
  lastReadChunkId: string | null;
  lastReadSentenceIdx: number;

  // Chapter-level progress drives the Story Map screen (FRONTEND.md §4).
  // Keyed by chapterIdx as string ("0", "1", ...). Absent chapters are 'unread'.
  chapterProgress: Record<string, ChapterProgress>;

  // Per-book voice configuration. In Phase 1a, this is auto-populated from
  // UserProfile defaults at parse time. In Phase 1b, the Studio lets the user
  // override before the book is shelved. Reader's voice panel reads from here.
  voiceConfig: VoiceConfig;
}

export interface ParseProgress {
  phase: 'pending' | 'extracting' | 'chunking' | 'characters' | 'embedding' | 'done' | 'failed';
  phaseProgress: number;         // 0..1 within current phase
  overallProgress: number;       // 0..1 across all phases
  startedAt: Timestamp | null;
  updatedAt: Timestamp;
  estimatedRemainingSec: number | null;
  // Per-phase summary stats, set when each phase completes
  stats: {
    chapters?: number;
    chunks?: number;
    characters?: number;
    embeddings?: number;
  };
  error: { phase: ParseProgress['phase']; message: string; recoverable: boolean } | null;
}

export interface ChapterProgress {
  status: 'unread' | 'in_progress' | 'completed';
  lastSentenceIdx: number;       // Resume cursor within the chapter
  completedAt: Timestamp | null;
  listenCount: number;           // # of full completions (Phase 2: surface "favorite chapters")
}

export interface VoiceConfig {
  narratorVoiceId: string;       // ElevenLabs voice id; overrides UserProfile.voicePreference
  pace: number;                  // 0.85..1.15, default 1.0
  mood: 'cozy' | 'dramatic' | 'whispered' | 'bedtime';
  ambientSoundscape: AmbientId | null;
  // characterVoices: Record<characterId, VoiceId>;   // Phase 2
}

export type AmbientId = 'rain' | 'hearth' | 'ocean' | 'wind' | 'forest';

// status is the high-level lifecycle stage. Read parseProgress.phase for the
// in-flight phase during 'parsing'.
export type StoryStatus =
  | 'uploading'    // File is being uploaded to Storage
  | 'parsing'      // Any of extracting/chunking/characters/embedding is active
  | 'ready'        // All parsing done; either in Studio (shelved=false) or Library (shelved=true)
  | 'failed';      // Parsing failed; user can retry from Studio

// ─── Chunk ─────────────────────────────────────────────────────────────────
// A chunk is one or two contiguous paragraphs (~300–500 words). It is the
// unit of TTS streaming, embedding, and retrieval.

export interface Chunk {
  id: string;                    // `${chapterIdx}-${chunkInChapterIdx}` zero-padded
  storyId: string;
  chapterIdx: number;
  chapterTitle: string | null;
  chunkInChapterIdx: number;
  text: string;                  // Raw, with sentence boundaries preserved
  sentences: Sentence[];         // Pre-computed offsets so client can render captions
  characterIds: string[];        // References to characters collection
  prevChunkId: string | null;
  nextChunkId: string | null;
  embedding: number[] | null;    // 1536 floats (text-embedding-3-small)
  tokenCount: number;            // For context-window budgeting at retrieval time
}

export interface Sentence {
  idx: number;                   // Index within the chunk
  text: string;
  charStart: number;             // Offset within chunk.text
  charEnd: number;
}

// ─── Character ─────────────────────────────────────────────────────────────

export interface Character {
  id: string;
  storyId: string;
  name: string;
  aliases: string[];             // "Lucy", "Lu", "the youngest"
  description: string;           // 1–2 sentences extracted at parse time
  firstAppearanceChunkId: string;
  voiceHint: string | null;      // "young girl, curious, slight lisp" — used by Realtime
}

// ─── Session ───────────────────────────────────────────────────────────────
// A session is one continuous reading attempt. A child returning to a story
// the next night starts a new session that references the prior cursor.

export interface Session {
  id: string;
  storyId: string;
  uid: string;
  startedAt: Timestamp;
  endedAt: Timestamp | null;
  startChunkId: string;
  startSentenceIdx: number;
  endChunkId: string | null;     // Updated on session close
  endSentenceIdx: number;
  interruptionCount: number;     // Light analytics
  totalNarrationMs: number;
  totalConversationMs: number;
}

export interface Turn {
  id: string;
  sessionId: string;
  occurredAtChunkId: string;
  occurredAtSentenceIdx: number;
  childTranscript: string;       // What the child said
  storyResponse: string;         // What the story said back (text, for replay & review)
  durationMs: number;
  createdAt: Timestamp;
}

// ─── ParseEvent ────────────────────────────────────────────────────────────
// One row per significant moment during parsing. Subscribed to live by the
// Studio Detail screen to render the live log. Kept in a subcollection (not
// on the Story doc) so the Story doc stays small under frequent updates.

export interface ParseEvent {
  id: string;                    // Auto
  at: Timestamp;
  phase: ParseProgress['phase'];
  message: string;               // Story-flavored, e.g.
                                 //   "chapter 14 done — found Brightbill, the geese, …"
                                 //   "embedded batch 3 of 7"
                                 //   "couldn't read chapter 22 — skipping"
  severity: 'info' | 'warn' | 'error';
}
```

---

## 3. Indexes

Firestore composite indexes (declared in `infra/firestore.indexes.json`):

| Collection group | Fields | Why |
|---|---|---|
| `stories` | `uid ASC, shelved ASC, status ASC, createdAt DESC` | Library vs Studio split + status filter |
| `chunks` | `storyId ASC, chapterIdx ASC, chunkInChapterIdx ASC` | Sequential reading |
| `chunks` | `storyId ASC, characterIds ARRAY_CONTAINS` | "What did Lucy say earlier?" retrieval |
| `sessions` | `uid ASC, storyId ASC, startedAt DESC` | "Resume where you left off" |
| `parseEvents` | `at DESC` (collection-level on a single story) | Live log query, limit 50 |

Embeddings are **not indexed by Firestore** — we do similarity search in the relay against a pinned in-memory map of `{chunkId → embedding}` loaded at session start. For Phase 1 books (max ~500 chunks ≈ 3MB of vectors per story), this is fast and free. Phase 2 moves to pgvector.

---

## 4. Storage layout

Firebase Storage paths:

```
users/{uid}/
  ├─ raw/{storyId}.{epub|txt}                Original upload, never deleted
  ├─ covers/{storyId}.jpg                    Extracted EPUB cover, optional
  └─ tts-cache/{storyId}/{chunkId}-{voiceId}.opus
                                              Pre-rendered narration audio,
                                              keyed by chunk + voice. Optional in MVP;
                                              the relay streams TTS live by default.
```

The `tts-cache` is **not built in Phase 1**. Listed here so we don't repaint walls when we add it in Phase 2 (estimated 60–80% cost reduction at scale).

---

## 5. Security rules (`infra/firestore.rules`)

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```

Storage rules mirror this:

```
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /users/{uid}/{allPaths=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid
                         && request.resource.size < 100 * 1024 * 1024;   // 100MB cap
    }
  }
}
```

---

## 6. Data invariants

These are enforced at write time and asserted at read time. Violations are recoverable but should be logged.

1. `Chunk.sentences[i].charEnd === Chunk.sentences[i+1].charStart` for all adjacent sentences.
2. `Chunk.prevChunkId` of the first chunk in a story is `null`.
3. `Chunk.nextChunkId` of the last chunk is `null`.
4. `Story.totalChunks` equals the count of documents in `stories/{id}/chunks`.
5. `Story.status === 'ready'` implies every chunk has a non-null `embedding`.
6. `Session.endSentenceIdx` is a valid index into `chunks/{endChunkId}.sentences`.

---

## 7. What is intentionally NOT modeled

- **No comments / reactions / social features.** Out of scope.
- **No multi-child profiles per user.** Phase 2 — adds a `children` subcollection and a `childId` on sessions.
- **No DRM / rights metadata.** Phase 2 — requires legal review before we touch it.
- **No per-chunk illustrations.** Phase 2 — adds an `illustrations` field on `Chunk` keyed by visual style.
- **No analytics events collection.** We rely on `Session.interruptionCount` and aggregate-on-read for Phase 1. Add a proper events pipeline when product needs it.
