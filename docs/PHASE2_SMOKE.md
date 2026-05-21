# Phase 2 Smoke Test

This is the current backend gate before Library UI work.

The smoke proves:

1. A finalized generation job can become a `stories/{storyId}` doc.
2. The Journey/Card pipeline can create module docs.
3. The first render window, `N=3`, becomes `READY`.
4. The first three modules have audio URLs.

## Deterministic Local Smoke

Runs without Firebase or Gemini credentials. This uses deterministic module specs,
bridges, SSML, and fake audio URLs.

```bash
corepack pnpm --filter @narrio/functions smoke:phase2
```

## Firestore Smoke

Set `NARRIO_PHASE2_SMOKE_LIVE=1` to seed a real `generationJobs/{id}` doc and run
the story factory plus Journey/Card pipeline directly against the configured
Firebase project or emulator.

By default this still uses deterministic agents and fake audio so it only checks
Firestore writes.

```bash
NARRIO_PHASE2_SMOKE_LIVE=1 corepack pnpm --filter @narrio/functions smoke:phase2
```

Useful flags:

```bash
NARRIO_PHASE2_SMOKE_UID=user-id
NARRIO_PHASE2_SMOKE_UPLOAD_COVER=1
NARRIO_PHASE2_SMOKE_REAL_AGENTS=1
NARRIO_PHASE2_SMOKE_REAL_AUDIO=1
```

For the full Gemini path, provide Gemini/Vertex credentials and set:

```bash
NARRIO_PHASE2_SMOKE_LIVE=1
NARRIO_PHASE2_SMOKE_REAL_AGENTS=1
NARRIO_PHASE2_SMOKE_REAL_AUDIO=1
GEMINI_TTS_MODEL=gemini-3.1-flash-tts-preview
GEMINI_TTS_VOICE=Kore
```

The full live path should leave behind:

- `generationJobs/{jobId}` with `storyId`
- `stories/{storyId}` with `status: READY`
- `stories/{storyId}/modules/module-001..003` with `status: READY`
- audio files under `audio/{storyId}/{moduleId}.mp3`
