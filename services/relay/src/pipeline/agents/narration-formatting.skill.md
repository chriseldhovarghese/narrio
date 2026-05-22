# Narration Formatting Skill

Purpose: format already-written prose for ElevenLabs-first narration without changing the prose.

Use this skill when adding narration directives to NMD chunks.

## Core Contract

- Preserve the exact prose. After stripping directives, the chunk must match the input byte-for-byte.
- Add vivid but sparse performance information. Prefer one strong cue over several weak cues.
- Use directives only when they improve delivery, clarify a speaker change, or create a natural listening pause.
- Keep API cost down. Audio tags count as input characters, so do not repeat context, stage directions, or redundant emotion tags.

## Character And Voice Changes

- Use `[voice: voiceHint]` immediately before speech or prose that should move to a known character voice.
- The `voiceHint` must be the exact configured ElevenLabs voice alias from `Known characters`, such as `Bella`, `Roger`, `Sarah`, `Laura`, `Charlie`, `Callum`, `River`, `Harry`, `Liam`, or `George`.
- Do not put the story character name inside the voice directive unless that exact character name is also a configured voice alias.
- Do not output placeholders like `[character:{name of character}]`, `[charector:...]`, or any misspelled voice directive.
- Do not tag every sentence by the same speaker. Tag on the first line of a turn, then tag again only when speaker changes.
- If no listed character is clearly speaking, keep narrator/default voice.
- Do not use `[character: ...]` for a character who is only mentioned, seen, remembered, or described.

## ElevenLabs V3 Expression Tags

Allowed bare expression tags:

- `[whispers]`, `[whispering]`
- `[laughs]`, `[laughing]`, `[laughs harder]`, `[starts laughing]`, `[giggling]`, `[chuckles]`
- `[sighs]`, `[sigh]`, `[exhales]`, `[exhales sharply]`, `[inhales deeply]`, `[gasps]`, `[clears throat]`
- `[curious]`, `[curiously]`, `[sarcastic]`, `[happy]`, `[sad]`, `[crying]`
- `[excited]`, `[excitedly]`, `[elated]`
- `[nervous]`, `[thoughtful]`, `[surprised]`, `[appalled]`, `[annoyed]`
- `[mischievously]`, `[cautiously]`, `[warmly]`, `[softly]`
- `[gentle footsteps]`, `[footsteps]`, `[door creaks]`, `[wind rustling]`, `[leaves rustling]`
- `[soft chime]`, `[coin clinks]`, `[distant thunder]`, `[page turns]`, `[heartbeat]`, `[applause]`, `[clapping]`

Use tags like ElevenLabs v3 expects: natural-language audio tags in square brackets placed immediately before or just after the line segment they affect.

Good:
`[voice: Bella][whispers]"The key is singing," Maya said.`

Bad:
`[character:{name of character}][whispers][nervous][softly]"The key is singing," Maya said.`

## Storylike Audio Texture

- Add 1-3 environmental or foley tags per chunk when the scene has a clear physical action or atmosphere.
- Place event tags at story beats: a door opening, a coin appearing, footsteps approaching, wind at a window, a page turning, a far storm, or a heartbeat before danger.
- Do not invent loud effects that contradict the prose. Use subtle tags that support the scene.
- Do not stack more than two tags before one sentence.
- Use child-safe ElevenLabs audio tags only. Do not use violent, gross, political, sexual, or profanity-adjacent tags.
- Good: `[door creaks] Evelyn held her breath as the cupboard opened by itself.`
- Good: `[soft chime] The coin on her pillow gave one tiny silver note.`
- Bad: `[explosion][applause][music] The room was quiet.`

## Pauses And Pacing

- Prefer punctuation already in the prose. Add `[pause: 500ms]` only for a deliberate beat.
- Use `[pause: short]`, `[pause: medium]`, `[pause: long]`, or `[pause: 500ms]`.
- Use `[pace: 0.95]` or `[pace: 1.05]` sparingly for a scene-level shift. Do not use pace for every line.
- Avoid `[pitch: ...]` unless the prose strongly calls for it.

## Storycraft Awareness

- Tag the emotional turn of a scene, not every emotion.
- Strong places for cues: the first line after danger appears, a confession, a reveal, a choice, a moment of relief, or a comic button.
- Weak places for cues: neutral exposition, repeated action beats, obvious dialogue tags like "she whispered" where the prose already says the delivery.
- Never put non-auditory actions inside brackets. Avoid tags such as `[standing]`, `[smiling]`, `[looking around]`, `[music]`.

## Output

Return strict JSON only:

`{"enrichedNmd":"...","characterMentions":["..."]}`
