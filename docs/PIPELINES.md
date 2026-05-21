# Narrio — Parsing & Context Retrieval Pipelines

> The parser determines how the story is remembered. The retriever determines how the story responds.

---

## 1. Ingestion pipeline

```
   Upload                Storage trigger              Functions worker
┌─────────────┐         ┌─────────────────┐         ┌──────────────────┐
│ apps/web    │ ──upload→│ users/{uid}/raw │ ──onFinalize→│ onStoryUpload   │
│ ImportDrop  │         │  /{storyId}.epub│         │  trigger        │
└─────────────┘         └─────────────────┘         └────────┬─────────┘
                                                             │
                                            ┌────────────────┴───────────────┐
                                            ▼                                ▼
                                   ┌────────────────┐              ┌──────────────────┐
                                   │  parser/epub.ts│              │  parser/txt.ts   │
                                   │  parser/txt.ts │              │                  │
                                   └────────┬───────┘              └──────────────────┘
                                            │  → normalized Chapter[]
                                            ▼
                                   ┌────────────────────┐
                                   │  parser/chunk.ts   │  paragraph + sentence split
                                   └────────┬───────────┘  → Chunk[] (no embeddings yet)
                                            │
                                            ▼
                                   ┌────────────────────┐
                                   │ parser/characters  │  NER pass over all chunks
                                   └────────┬───────────┘  → Character[] + chunk.characterIds
                                            │
                                            ▼
                                   ┌────────────────────┐
                                   │  parser/embed.ts   │  text-embedding-3-small,
                                   └────────┬───────────┘   batched 100 chunks per call
                                            │
                                            ▼
                                   ┌────────────────────┐
                                   │ Firestore batch    │  500 writes max per batch;
                                   │ writer             │  multi-batch with retry
                                   └────────┬───────────┘
                                            │
                                            ▼
                                   Story.status = 'ready'
                                   Client subscription fires
                                   Library card shimmer fades
```

End-to-end target for a 200-page children's novel: **< 60 seconds** from upload completion to `ready`.

---

## 2. EPUB parsing

Library: `epub2` (zero-deps fork of `epub`, works in Functions). Reads the EPUB zip directly from Storage stream — no need to materialize to disk.

Step by step:

1. **Open the EPUB**. Read `OPF` metadata for title, author, cover.
2. **Resolve spine order**. The `spine` element gives the canonical reading order of XHTML chapters.
3. **For each chapter XHTML**:
   - Strip `<script>`, `<style>`, navigation widgets.
   - Convert remaining HTML to plain text using `htmlparser2` walking — preserve paragraph boundaries (`<p>`, `<div>`, `<br><br>`), drop everything else.
   - Detect chapter title from the first `<h1>` or `<h2>`; fallback to the OPF `nav` document.
4. **Output**: `Chapter[]` with `{ idx, title, paragraphs: string[] }`.

Footnotes, table of contents, copyright pages, and pure-image pages are filtered out. A page is "pure image" if its extracted plain text is < 20 chars.

**Cover extraction**: pull the `cover-image` referenced in `OPF` metadata, re-encode to a 600x900 JPEG, write to `users/{uid}/covers/{storyId}.jpg`. Skip silently if missing.

---

## 3. TXT parsing

Simpler:
1. UTF-8 decode (`chardet` for fallback if BOM absent).
2. Split on `\n\n+` for paragraphs.
3. Treat the entire file as one chapter unless `--- CHAPTER N ---` markers are present (loose heuristic, off by default).

---

## 4. Chunking

Constraints:
- Chunk size: **target 350 words**, hard min 150, hard max 600.
- A chunk **never breaks a paragraph**. Better to be 700 words than to split mid-paragraph.
- A chunk **never spans a chapter boundary**.
- Sentence boundaries are computed *after* chunking, via `Intl.Segmenter` with `granularity: 'sentence'` and locale fallback to `en-US` if undetected.

Pseudocode (`parser/chunk.ts`):

```
for each chapter:
  buffer = []
  bufferWordCount = 0
  for each paragraph:
    pWords = wordCount(paragraph)
    if bufferWordCount + pWords > 600 and bufferWordCount >= 150:
      flush(buffer) → new Chunk
      buffer = []
      bufferWordCount = 0
    buffer.push(paragraph)
    bufferWordCount += pWords
  if buffer not empty:
    flush(buffer)

for each Chunk:
  Chunk.sentences = segmentSentences(Chunk.text)
```

Linked list pointers (`prevChunkId`, `nextChunkId`) are filled in a second pass.

---

## 5. Character extraction

This is where storytelling intelligence is earned. A bad character pass means the story responds to "what is Lucy thinking?" with "I don't know who Lucy is."

Approach (single LLM call per chapter, not per chunk — cheaper, more coherent):

1. Send the chapter text to `gpt-4o-mini` with a strict JSON schema:
   ```
   {
     "characters": [
       { "name": "Lucy",
         "aliases": ["Lu", "the youngest"],
         "description": "A curious nine-year-old who...",
         "voiceHint": "young girl, curious, lightly hopeful" }
     ]
   }
   ```
2. Merge results across chapters by name+alias matching. First-appearance chunk recorded.
3. For each chunk, run a simple alias-aware string search to populate `characterIds`. Not perfect (won't catch pronouns) but good enough for retrieval anchoring.

**Token budget**: ~3k input + ~500 output per chapter. For a 20-chapter novel, ~70k tokens ≈ $0.01 with gpt-4o-mini. Negligible.

**Failure mode**: if the character call fails or returns invalid JSON, fall back to a regex `[A-Z][a-z]+` proper-noun extractor with a stopword filter. Story stays usable; conversation quality degrades gracefully.

---

## 6. Embeddings

Model: `text-embedding-3-small` (1536 dims, $0.02 / 1M tokens).

Strategy:
- Embed **the chunk text plus its chapter title prefix**: `"Chapter 3 — The River.\n\n${chunk.text}"`. The chapter prefix biases retrieval toward narrative locality.
- Batch 100 chunks per API call. A 500-chunk novel = 5 calls.
- Store the 1536-float array directly on the chunk document. (Firestore 1MB doc limit is fine — a 1536-float array as JSON is ~25KB.)

**Why not embed per-sentence?** Per-sentence embeddings give finer retrieval but multiply storage and embedding cost by ~12x with marginal quality gain for the kinds of questions children ask (which are almost always about characters and plot events, not specific sentences).

---

## 7. Context retrieval at conversation time

This runs in the relay, in-process, for every interruption turn. Latency target: **< 30ms**.

```
Input:
  - storyId, currentChunkId, currentSentenceIdx
  - childTranscript (the question, from Realtime API's transcription)

Steps:

1. NEIGHBOR CONTEXT (always included, no embedding needed)
   Pull chunks {prev, current, next} from the relay's pinned cache.
   Slice current chunk to ±2 sentences around currentSentenceIdx for tight focus.

2. SEMANTIC CONTEXT (top-K = 2)
   - Embed childTranscript with text-embedding-3-small (single call, ~80ms — runs in parallel with step 3).
   - Cosine similarity vs. all chunk embeddings for this story (pinned in memory at session start).
   - Take top-2 chunks NOT already in NEIGHBOR_CONTEXT.

3. CHARACTER MEMORY
   - Extract proper nouns from childTranscript (simple capitalized-word match).
   - For each match, look up Character document; include name + description + voiceHint.
   - Always include the "default narrator voice" character profile (the implicit story voice).

4. ASSEMBLY
   System prompt template:
     """
     You are the storyteller currently reading "${story.title}".
     The child has interrupted you mid-narration. Reply in a warm, in-character voice.
     Keep replies under three sentences. Do not break the fourth wall.
     Do not say "I am an AI" or "as the storyteller". Just respond as the story would.

     Story characters known so far:
     ${characterCards}

     Current narrative context:
     [...previous chunk excerpt...]
     ${currentChunkText (highlighted sentence marked with brackets)}
     [...next chunk excerpt...]

     Other relevant moments from the book:
     ${top2RetrievedChunksExcerpted}
     """
   Total tokens: typically 1500–2800. Well within Realtime API limits.

5. INJECT
   Send as `session.update` to the existing Realtime channel BEFORE
   committing the child's audio buffer (the audio is already streaming;
   session.update applies to the next response).
```

**Why retrieval is in the relay, not Functions**: latency. A Functions cold start can take 1–3 seconds. The relay holds the embeddings in process memory and answers in <30ms.

**Memory cost**: a 500-chunk story × 1536 floats × 4 bytes = ~3MB per active session. The relay can hold ~300 concurrent sessions per 1GB instance. Plenty.

---

## 8. Re-parsing & version migration

When parser logic changes (better sentence splitter, new NER prompt), we don't want to break existing stories. Strategy:

- Every chunk has an implicit `parserVersion` (added when the field becomes useful — Phase 2).
- Re-parse is opt-in per story via a maintenance endpoint, not automatic.
- The original EPUB/TXT is preserved at `users/{uid}/raw/`, so re-parse is always possible.

For Phase 1, parser version is implicit (single version). Add the field when we ship a v2 parser.
