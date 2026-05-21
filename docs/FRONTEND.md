# Narrio — Frontend & UX Architecture

> The reader is a meditation, not a dashboard. Every pixel earns its place.

---

## 1. Screens

Six routes. Two top-level destinations: **Library** (the bookshelf) and **Studio** (the workshop).

```
/                     Library         Netflix-style rails of ready stories
/studio               Studio Index    In-progress & draft books; create new
/studio/:storyId      Studio Detail   Single-book preparation workspace
/story/:storyId       Story Map       Chapter constellation; entry to Reader
/read/:storyId        Reader          The main event
/settings             Settings        Voice, speed, ambient soundscape
```

The flow has two paths:

- **Creating**: `Library → Studio → Studio Detail (prepare) → Library` (the book lands in the library when ready).
- **Reading**: `Library → Story Map → Reader`.

The top nav has two tabs — **Library** and **Studio** — separating finished work from work in progress. A welcome / sign-in flow gates `/` for unauthenticated users. Anonymous auth on first visit; "save your library" prompt to upgrade later.

## 1a. Design ethos: no gamification

Narrio shows progression — completed chapters glow, current chapter pulses — but **never** uses gamification mechanics:

- No XP, points, stars, fireflies, or badges visible to the child.
- No streaks, "don't break the chain," or daily-goal pressure.
- No locked content; every chapter is jumpable.
- No confetti, scoreboards, or completion modals.
- Chapter completion is marked by a single soft particle bloom on the Story Map node, nothing more.

The journey UI exists to make the *book* feel like a magical world to walk through. It is cartography, not arcade.

---

## 2. The Reader screen

This is 90% of the product. The transcript is the hero — the orb and voice controls live alongside it but never above it. The reading surface is for *reading*.

### 2.1 Desktop layout (≥ 1024px)

```
┌────────────────────────────────────────────────┬─────────────────────────┐
│   · ch 3 · across the moor ·                   │                         │
│                                                 │                         │
│                                                 │                         │
│   ─ previously read (dimmed 30%) ─              │         ◯               │
│   "She crept along the cold stone …"            │    NARRATION ORB        │
│                                                 │                         │
│                                                 │    ❍ mute    ✕ end      │
│   ◉  CURRENT — Playfair Italic, 32px, 100%      │                         │
│   "Lucy held her breath and listened            │    (75% height)         │
│    for the sound she half-feared and            │                         │
│    half-hoped to hear."                         │                         │
│                                                 │                         │
│                                                 │                         │
│   ─ next (60%, fades in as TTS approaches) ─    ├─────────────────────────┤
│   "From beyond the door came …"                 │  VOICE & MODULATION     │
│                                                 │                         │
│                                                 │  ◐ Narrator   Aria  ▾   │
│                                                 │  ◐ Pace       1.00× ▾   │
│   scroll to seek — auto-resumes after 1.2s     │  ◐ Mood       cozy  ▾   │
│                                                 │  ◐ Soundscape rain  ▾   │
│                                                 │                         │
└────────────────────────────────────────────────┴─────────────────────────┘
       75% width                                          25% width
```

Layout proportions:
- Page split **75 / 25** horizontally (left / right).
- Right column split **75 / 25** vertically (orb / voice panel).
- The orb area is square at its natural breakpoint; if the right column gets wider on ultra-wide screens, the orb stays at a max 320px and centers within its tile.

### 2.2 Mobile layout (< 1024px)

The 75/25 split doesn't survive on a phone. The orb pins as a 96px floating element in the top-right corner; voice/modulation lives in a bottom sheet.

```
┌──────────────────────────────────────┐
│  · ch 3 · across the moor ·    ◯ orb │  ← orb floats top-right
│                                       │     (taps expand to full center
│                                       │      view during interruption)
│  ─ previously read (dimmed) ─         │
│  "She crept along the cold …"         │
│                                       │
│  ◉  CURRENT                            │  ← transcript fills the screen
│  "Lucy held her breath and             │
│   listened for the sound she           │
│   half-feared and half-hoped …"        │
│                                       │
│  ─ next (60%) ─                       │
│  "From beyond the door came …"        │
│                                       │
│  ↓ scroll to seek                     │
│                                       │
│  [⚙ voice]   [❍ mute]   [✕ end]      │  ← bottom bar
└──────────────────────────────────────┘
```

`[⚙ voice]` opens a bottom sheet with the same controls as the desktop voice panel. The orb expands to a centered full-size view during `LISTENING` / `RESPONDING` so the child sees the story "is listening" without ambiguity.

### 2.3 The transcript surface

Typography:
- Current sentence: **Playfair Display Italic 32px desktop / 22px mobile**, color `--text-narration` (#E8DEC8), 100% opacity, letter-spacing -0.01em, line-height 1.5.
- Adjacent sentences (±1): same font, 60% opacity.
- Surrounding sentences (±2 to ±5): 30% opacity, smaller (24px / 18px).
- Beyond ±5: not rendered — recycled out of the DOM. The transcript virtualizes at sentence granularity.

A subtle gradient mask at the top and bottom edges fades sentences into the background — the dreamy effect.

Vertical centering: the **current sentence is always centered** in the visible transcript area when narration is at its natural cursor. When the user scrolls, the current sentence detaches from center and is replaced by the seek target.

### 2.4 Scroll-to-seek mechanics

The most distinctive Reader interaction. Detailed because it's worth getting right.

```
   T=0      Narration playing. Current sentence centered, highlighted.
   T=Δ      User scrolls (wheel, swipe, or arrow keys).
            → Within 80ms: narration gain ramps 1.0 → 0.05 (ducked, not muted).
            → Current sentence highlight DETACHES from playback.
            → A "playback anchor" (soft gold underline) marks the playing
              sentence, even when it scrolls off-screen.
            → The sentence nearest screen center gets a "seek target"
              outline (1px gold ring, no fill).

   user keeps scrolling
            → Seek target follows whichever sentence is centered.
            → Playback anchor stays where it was.

   T=stop   User stops scrolling.
            → 1200ms grace window. If they scroll again, no action.
            → On grace expiry:
                if seek-target === playback-anchor:
                  un-duck. Narration resumes from where it was.
                else:
                  audio scheduler discards buffered audio,
                  requests TTS from new sentence,
                  gain ramps 0.05 → 1.0 over 300ms.
                  Current-sentence highlight re-attaches to seek target.
```

**Why 1200ms grace, not instant**: the user often glances back to re-read a sentence with their eyes, then keeps going. Instant seek punishes that behavior. The grace lets the user say "no, I'm just peeking" by scrolling back to the playback anchor.

**Tap to seek directly**: tapping any sentence overrides the grace window entirely — instant seek with the 300ms gain ramp.

**Scroll is locked during interruption**: when the FSM is in `LISTENING` or `RESPONDING`, the transcript does not scroll. We do not interrupt an interruption.

**Chapter boundary**: scrolling past the start/end of the current chapter does NOT auto-load the neighbor. A soft `← previous chapter` or `next chapter →` affordance appears at the boundary; tapping it loads.

**Implementation notes**:
- Scroll position → centered sentence resolution uses `IntersectionObserver` with rootMargin `-40% 0% -40% 0%` to detect which sentence overlaps the middle 20% of the viewport.
- The 1200ms grace is a `setTimeout` cleared on every `scroll` event; expires only after 1200ms of true stillness.
- Audio scheduler needs a `seek(sentenceIdx)` method that:
  1. Cancels in-flight TTS frames (the relay handles this via a `narration.cancel` event).
  2. Discards buffered audio in the AudioContext.
  3. Requests `narration.request` with the new sentence index.
  4. Re-applies the gain ramp on resume.

### 2.5 The Narration Orb

The single most important visual in Narrio. It expresses the playback state without words.

| FSM state | Orb appearance |
|---|---|
| `NARRATING` | Warm gold (#F5C36E → #B8893B radial). Pulse at 0.6 Hz with amplitude modulated by current audio RMS (0..1 mapped to 0.9..1.1 scale). |
| `DUCKING` | Color easing toward soft white over 200ms. Pulse rate accelerates slightly. |
| `LISTENING` | Soft moonlight white (#F0E9D6 → #C8C0A8). Pulse at 1.2 Hz, amplitude driven by *mic* input. |
| `RESPONDING` | Warm blue (#7BA7F0 → #4A6BB8). Pulse from gpt-realtime audio RMS. |
| `RESUMING` | 400ms ease back to gold. |
| `PAUSED` | Static, slightly desaturated. No pulse. |
| `SCRUBBING` | Held at current state's color, pulse slowed by 50%. A soft "seeking" ring breathes outward at 0.4 Hz to signal the system is waiting on the user. |

Implementation: A single `<canvas>` element using **WebGL via Three.js** for the radial gradient and noise, with shader uniforms updated each frame from `playbackStore.audioRms` and `playbackStore.fsmState`. Fallback for low-power devices: pure CSS radial-gradient with Framer Motion driving scale and color.

The orb sits in the **top 75% of the right column** on desktop with two micro-controls below it: `❍ mute` (toggles mic) and `✕ end` (ends the session, returns to Story Map after a soft confirm). Both controls are 32px circles, glass-panel style, no text labels — the icons are recognizable.

Critical: the orb must respond to amplitude within **one animation frame** (16ms). Lag here breaks the illusion that the story is alive.

### 2.6 Voice & modulation panel

The bottom 25% of the right column on desktop. A square glass panel with four dropdowns:

| Control | Phase | Notes |
|---|---|---|
| Narrator voice | 1b | List of available ElevenLabs voices, each with a `▶ preview` button that plays a 4-second sample of the current sentence in that voice |
| Pace | 1b | Slider 0.85×–1.15×. Applied via TTS request parameter; takes effect on next chunk boundary |
| Mood | 1b | Dropdown: cozy / dramatic / whispered / bedtime. Injected into TTS provider's style parameter |
| Soundscape | 1b | Optional ambient bed (rain, hearth, ocean, none). Plays on a separate gain node at -18dB; ducks during interruption alongside narration |

**In Phase 1a, the panel shows but its controls are read-only** — they reflect the user's defaults from `/settings` and explain "voice options will be tunable per book in a coming update." This keeps the layout final from day one; we just enable controls in Phase 1b without re-flowing the screen.

### 2.7 Chapter ribbon

A small pill at the top-center showing the current chapter title in Playfair Display Italic 13px, all-lowercase, `--text-mute` color. Examples: `· ch. 3 · across the moor ·`, `· ch. 1 · the boy at the door ·`.

- Tap → returns to `/story/:storyId` (the Story Map). First tap shows a soft confirm prompt ("leave the story?") to prevent accidents mid-narration.
- Updates when the next chunk crosses a chapter boundary.
- Fades to 30% opacity after 5s of no interaction; back to 100% on any user input.

### 2.8 What the Reader does NOT have

- Bottom progress bar
- Chapter beads
- Volume slider (system volume only)
- Skip-chapter buttons
- Bookmark / favorite icons
- Highlight / annotation tools
- A second caption strip (the transcript replaces the old caption-strip concept entirely)

Bedtime screens should not feel like dashboards.

---

## 3. The Library screen — Netflix vibe, dark-lantern version

Horizontal rails like Netflix, but the rails breathe and the cards glow. Hero is a continue-tonight card, never a marketing splash.

```
┌──────────────────────────────────────────────────────────────────────────┐
│   Narrio                                              ⊕  add    ⚙        │
│                                                                          │
│   ╔══════════════════════════════════════════════════════════════════╗   │
│   ║      · ·  ·   ✦  ·   ambient particles  ·    ✦  · ·  ·             ║   │
│   ║                                                                    ║   │
│   ║                    The Secret Garden                               ║   │
│   ║                    chapter 7 of 27 · paused mid-sentence           ║   │
│   ║                                                                    ║   │
│   ║                    ▶  continue tonight                             ║   │
│   ╚══════════════════════════════════════════════════════════════════╝   │
│                                                                          │
│   tonight's tales                                              ⤐         │
│   ┌─────────┐  ┌─────────┐  ┌─────────┐  ┌─────────┐  ┌─────────┐       │
│   │  cover  │  │  cover  │  │  cover  │  │  cover  │  │  cover  │       │
│   │ ░ 64% ░ │  │ ░ 31% ░ │  │         │  │ ░  8% ░ │  │ ░ 92% ░ │       │
│   └─────────┘  └─────────┘  └─────────┘  └─────────┘  └─────────┘       │
│                                                                          │
│   recently added                                               ⤐         │
│   ┌─────────┐  ┌─────────┐  ┌─────────┐  ┌─────────┐  ┌─────────┐       │
│   │  cover  │  │  cover  │  │preparing│  │preparing│  │   +     │       │
│   │         │  │         │  │  62%    │  │  18%    │  │ a new   │       │
│   │         │  │         │  │ ▒▒▒▒▒   │  │ ▒▒      │  │  tale   │       │
│   └─────────┘  └─────────┘  └─────────┘  └─────────┘  └─────────┘       │
│                                                                          │
│   short tales · under 20 minutes                               ⤐         │
│   ...                                                                    │
└──────────────────────────────────────────────────────────────────────────┘
```

### 3.1 Rail composition

Rails are rendered top-to-bottom in this order. A rail is hidden entirely when it has zero items.

| Rail | Source | Phase |
|---|---|---|
| **Tonight's tales** | Stories with `lastReadChunkId != null`, sorted by most-recently-read | 1 |
| **Recently added** | Stories sorted by `createdAt DESC`, includes parsing-in-progress | 1 |
| **Short tales · under 20 min** | Stories with `totalDurationSec < 1200` | 1 |
| **Long sagas** | Stories with `totalDurationSec >= 7200` (2h+) | 1 |
| **Stories that asked back** | Stories sorted by aggregate `Session.interruptionCount` | 2 |

The hero card is the most-recently-paused story, or — on a fresh account — a poetic "import your first tale" CTA with ambient particles.

### 3.2 Card behaviors

- Glass-panel cards (`backdrop-blur(20px)` + `1px border rgba(255,255,255,0.05)`).
- Cover image gently scales (1.0 → 1.02) on hover with a soft radiant glow ring.
- A thin gold progress bar across the bottom of the cover shows reading position.
- Tap → navigates to `/story/:storyId` (Story Map), not directly to Reader.
- Long-press → delete confirmation, dressed in calm language.
- Stories in `parsing` state show a soft shimmer overlay, a percentage, and a "preparing" label. They are tappable to view parse progress, not playable until ready.
- The `+ a new tale` tile is always the last item in *recently added* (never in another rail).

### 3.3 Horizontal scroll mechanics

- Mouse wheel scrolls vertically through rails; trackpad swipe and touch drag scroll within a rail.
- Each rail has subtle gradient masks at the edges to suggest more content.
- No left/right chevrons by default (touch-first); add them only if user testing shows desktop users miss them.

---

## 4. The Story Map screen

The screen between the Library and the Reader. It is the book's portrait — a constellation of chapters along a winding path of light. Every chapter is jumpable.

```
┌──────────────────────────────────────────────────────────────────────────┐
│   ←  back                                                                │
│                                                                          │
│         · ·  ✦  ·    soft ambient backdrop in the book's mood  · ✦ · ·  │
│                                                                          │
│                              The Secret Garden                           │
│                            Frances Hodgson Burnett                       │
│                                                                          │
│              ─────────────────────────────────────                       │
│              27 chapters · 4 h 12 min · paused at chapter 3             │
│                                                                          │
│                                                                          │
│                ●━━━━━━━ Chapter 1                                        │
│                ┃        There is no one left                             │
│                ┃        heard last night · 9 min                         │
│                ●                                                         │
│                 ┃                                                        │
│                  ●━━━━━ Chapter 2                                        │
│                  ┃      Mistress Mary, quite contrary                    │
│                  ┃      heard last night · 11 min                        │
│                  ●                                                       │
│                 ┃                                                        │
│                ●━━━━━━━ Chapter 3                                        │
│                ◉◉◉◉◉    Across the moor                                  │
│                ┊        paused here · 2 min in of 8 min                  │
│                ◯                                                         │
│                 ┊                                                        │
│                  ◯━━━━━ Chapter 4 · Martha · 14 min                      │
│                  ┊                                                       │
│                   ◯                                                      │
│                   ┊                                                      │
│                    ◯━━━ Chapter 5 · The cry in the corridor · 12 min     │
│                    ┊                                                     │
│                     ◯  (rest dim, vertical scroll)                       │
│                                                                          │
│                                                                          │
│                    [  ▶  continue from chapter 3  ]                      │
│                    [  ↺  start over from chapter 1  ]                    │
└──────────────────────────────────────────────────────────────────────────┘
```

### 4.1 Visual language

| Element | State | Style |
|---|---|---|
| Node | `completed` | Filled gold (#F5C36E), 1px gold glow ring, no animation |
| Node | `in_progress` (current) | Pulsing gold halo at 0.6 Hz, slightly larger radius |
| Node | `unread` | Hollow circle, soft moonlight stroke (rgba(232,222,200,0.35)) |
| Connecting line | Between two completed | Solid 1px gold, subtle gradient |
| Connecting line | Touching `in_progress` | Gradient fade gold → moonlight |
| Connecting line | Between two unread | Dotted 1px moonlight at 30% opacity |
| Chapter title | `completed` | `--text-narration` (warm cream), regular weight |
| Chapter title | `in_progress` | Same color, italic, Playfair Display Italic |
| Chapter title | `unread` | `--text-mute` |
| Time badge | All | JetBrains Mono 11px, all-caps, `--text-mute` |

### 4.2 Path shape

The connecting path is **not** a straight line. It gently zigzags — each node shifts 24–48px horizontally from the previous one, alternating direction. This is what makes it feel like a journey rather than a checklist. Generate the curve with a `<path>` using cubic Béziers between node centers.

The path scrolls vertically. On mobile, the whole screen scrolls; on desktop, the title block sticks to the top while the path scrolls beneath.

### 4.3 Interactions

- **Tap any node** → navigate to `/read/:storyId` with `?chapter=N&sentence=0` query (or last-saved sentence if returning to current chapter).
- **Tap the primary CTA** at the bottom → resume exactly where you left off (chapter + sentence cursor).
- **Tap "start over"** → `/read/:storyId` with `?chapter=0&sentence=0`. Confirms with a soft prompt: "begin again from the first page?"
- **Long-press a completed chapter** → "listen again" affordance; soft option to mark as unread (resets `lastSentenceIdx` for that chapter; never resets character memory for the session).
- All chapters are **freely jumpable**. No locks. A child re-listening to their favorite chapter is the entire point.

### 4.4 Chapter completion bloom

The single permitted "reward" moment. When a chapter transitions `in_progress → completed`:

1. The node fades from pulsing gold → static gold over 600ms.
2. A single particle bloom emits 12–18 motes radiating outward, fading over 1.2s.
3. The connecting line to the next node fills in gold.

No sound effect. No modal. No "Great job!" The story keeps going.

This bloom is only visible if the user is on the Story Map at the moment of completion (rare — most completions happen during Reader playback). If they return to the map later, the node is just gold; the bloom is a moment, not a state.

### 4.5 Empty / preparing states

- **Parsing in progress**: the path is replaced by a single centered shimmer pulse with chapter count populating ("preparing chapter 3 of 27..."). The metadata block is filled in as soon as parsing completes its first pass; chapters animate in as they're chunked.
- **Parse failed**: a single calm sentence ("this tale couldn't be opened — try again or import a different file") and a back button. No stack traces, no red.

---

## 5. The Studio

The workshop. Where books are imported, prepared, and tuned before they appear in the Library. Replaces the original Import screen — drag-drop now lives inline within the Studio Index.

### 5.1 Studio Index — `/studio`

Lists books in preparation and drafts. The top of the page is itself a drop target — drag a file anywhere onto the page to begin a new creation.

```
┌──────────────────────────────────────────────────────────────────────────┐
│   ← Library                       Studio                  ⊕ new tale     │
│                                                                          │
│                                                                          │
│   in progress                                                            │
│   ┌──────────────────────────────────────────────────────────────────┐   │
│   │ ░░░░ The Wild Robot                                              │   │
│   │      Peter Brown                                                 │   │
│   │      ▒▒▒▒▒▒▒▒▒▒▒▒░░░░░░░  62%  ·  identifying characters · ~28s  │   │
│   │      ↳ Found chapter 14: "Brightbill's first flight"             │   │
│   └──────────────────────────────────────────────────────────────────┘   │
│                                                                          │
│   ┌──────────────────────────────────────────────────────────────────┐   │
│   │ ░░░░ Charlotte's Web                                             │   │
│   │      E. B. White                                                 │   │
│   │      ▒▒▒░░░░░░░░░░░░░░░░  18%  ·  generating embeddings · ~2m    │   │
│   │      ↳ Embedding batch 2 of 7                                    │   │
│   └──────────────────────────────────────────────────────────────────┘   │
│                                                                          │
│                                                                          │
│   drafts                                                                 │
│   ┌─────────┐  ┌─────────┐  ┌─────────┐                                  │
│   │  cover  │  │  cover  │  │  cover  │                                  │
│   │  ready  │  │  ready  │  │  ready  │                                  │
│   │         │  │         │  │         │                                  │
│   └─────────┘  └─────────┘  └─────────┘                                  │
│   Matilda      Coraline     Tom Sawyer                                   │
│   tap to finalize ↑                                                      │
│                                                                          │
└──────────────────────────────────────────────────────────────────────────┘
```

Behaviors:

- **`⊕ new tale`** opens a native file picker (EPUB / TXT). Drop anywhere on the page also works.
- **"in progress"** lists rows are wide, not tiles — the live log line beneath the progress bar is the point. Each row links to its Studio Detail.
- **"drafts"** are stories where parsing completed but the user has not finalized them (this concept only exists in Phase 1b+; in Phase 1a, books go directly from `in progress` to `Library`).
- Errors surface as a calm amber note on the row itself ("we couldn't open this file — try a different EPUB"). Never modal, never red.
- Long-press a row → delete confirmation, dressed in calm language.

### 5.2 Studio Detail — `/studio/:storyId`

A single-page workspace, sectioned vertically, no tabs. Everything visible. Scrolling reveals progressively less-urgent panels.

```
┌──────────────────────────────────────────────────────────────────────────┐
│   ←  Studio                                                              │
│                                                                          │
│                          The Wild Robot                                  │
│                          Peter Brown · imported just now                 │
│                                                                          │
│   ════════════════════════════════════════════════════════════════       │
│   ░  PREPARING                                              ~28s left   │
│   ────────────────────────────────────────────────────────────────       │
│   ✓ extracting text                              0.4s   (24 chapters)   │
│   ✓ chunking                                     1.2s   (247 chunks)    │
│   ◐ identifying characters     ▒▒▒▒▒▒▒░░░  62%   18s    (14/24)         │
│   ◯ generating embeddings                        — — —                  │
│                                                                          │
│   live log                                                               │
│     19:42:11   chapter 14 done — found Brightbill, the geese, …          │
│     19:42:09   chapter 13 done — Roz, the kits, …                        │
│     19:42:06   chapter 12 done — Brightbill, Roz, …                      │
│                                                                          │
│   ════════════════════════════════════════════════════════════════       │
│   ▢  NARRATOR VOICE                                          (Phase 1b) │
│   ────────────────────────────────────────────────────────────────       │
│   choose how this tale will be read.                                    │
│                                                                          │
│   ◉ Aria         warm, lilting     [▶ preview]                          │
│   ◯ Calder       deep, calm        [▶ preview]                          │
│   ◯ Wren         young, curious    [▶ preview]                          │
│                                                                          │
│   ─ modulation ─                                                         │
│     pace        ──●──────────  1.00×                                    │
│     mood        cozy ▾                                                   │
│     soundscape  rain on a window ▾  · or none                            │
│                                                                          │
│   ════════════════════════════════════════════════════════════════       │
│   ☷  CHARACTERS                                              (Phase 2)  │
│   ────────────────────────────────────────────────────────────────       │
│   we found 8 characters in this tale. you'll be able to give each       │
│   their own voice in a coming update. for now they all share the         │
│   narrator's voice with subtle inflection shifts.                       │
│                                                                          │
│     Roz      ⌑  the protagonist                                          │
│     Brightbill   the gosling                                             │
│     Fink     the fox                                                     │
│     ...                                                                  │
│                                                                          │
│   ════════════════════════════════════════════════════════════════       │
│   ◈  PREVIEW                                                 (Phase 1b) │
│   ────────────────────────────────────────────────────────────────       │
│   listen to a sample chapter before adding to your library.              │
│                                                                          │
│   ▾ chapter 1 · Where the Robot Came From   [▶ preview]                 │
│                                                                          │
│   ════════════════════════════════════════════════════════════════       │
│                                                                          │
│              [  ✦  add to library  ]      [  delete draft  ]             │
└──────────────────────────────────────────────────────────────────────────┘
```

### 5.3 The PREPARING panel — background process UI

This is what makes the Studio feel sophisticated. It is fed from the `Story.parseProgress` document and the `parseEvents` subcollection (see DATA_MODEL.md §2).

Per-phase visual states:

| Phase state | Visual |
|---|---|
| `pending` (not yet started) | `◯` hollow circle, muted text, no time |
| `active` (current) | `◐` half-filled with breathing animation, progress bar, ETA in seconds |
| `done` | `✓` filled gold check, total time taken, summary count (chapters / chunks / characters) |
| `failed` | `⌀` amber outlined circle, single-sentence error message, retry affordance |

The four phases in order:

1. **Extracting text** — EPUB → chapters with cleaned text. Usually < 1s.
2. **Chunking** — chapters → chunks with sentence offsets. Usually < 2s.
3. **Identifying characters** — per-chapter LLM call. Parallelized across chapters. 15–25s typical.
4. **Generating embeddings** — chunk batches to `text-embedding-3-small`. 5–15s typical.

The **live log** below the phases shows the most recent 6 events from the `parseEvents` subcollection, oldest at the bottom (terminal-style). Each event has a timestamp and a one-line story-flavored message: `"chapter 14 done — found Brightbill, the geese, …"`. This is generated by the parser deliberately to feel like *progress*, not *output*.

ETA computation: phases 1-2 use median historical timings; phases 3-4 use `remaining_units × avg_unit_time_so_far`. Updates every 500ms via a Firestore listener.

Failure handling: if any phase fails, the panel collapses higher phases into a single `done` row and expands the failed phase with a `[ try again ]` button. No exception traces — the parser logs to Cloud Logging while showing the user only a calm one-liner.

### 5.4 What happens after `add to library`

- The story's `status` transitions from `ready` (in Studio) to a state tracked as "in Library." (Implementation: a single `Story.shelved: boolean` field where Studio shows shelved=false, Library shows shelved=true.)
- The Studio row animates downward and fades; the same card animates into the Library, dropping into the "Recently added" rail.
- In Phase 1a, this transition is automatic when parsing completes — there is no manual finalize step. Phase 1b enables the manual finalize so the user can choose a voice first.

### 5.5 Phase boundaries — what's in MVP

| Element | Phase |
|---|---|
| Drop-anywhere upload | 1a |
| Studio Index with progress rows | 1a |
| PREPARING panel with all four phases + live log + ETA | 1a |
| Auto-transition to Library on parse completion | 1a |
| Studio Detail page | 1a |
| Narrator voice selection + preview | 1b |
| Pace / mood / soundscape pickers | 1b |
| Manual `add to library` finalize step | 1b |
| Drafts rail (books with parsing done but not finalized) | 1b |
| Character voices assignment | 2 |
| Chapter editing (rename / merge / split) | 2 |
| Voice cloning | 2 |

The Phase 1a Studio is a *waiting room with personality*. The Phase 1b Studio becomes a creator workspace.

---

## 6. Component tree

```
<App>
├── <RootLayout>                      Background gradient, ambient particles, top nav
│   ├── <Library />                   /
│   │   ├── <HeroCard />              Continue-tonight or first-tale CTA
│   │   └── <Rail />                  Repeated; horizontal scroll of <StoryCard>
│   │       └── <StoryCard />
│   ├── <StudioIndex />               /studio
│   │   ├── <DropZone />              Drop-anywhere file target overlay
│   │   ├── <PreparationRow />        Wide row with progress + live log line
│   │   └── <DraftCard />             Phase 1b only
│   ├── <StudioDetail />              /studio/:storyId
│   │   ├── <PreparingPanel />        Phases + live log; Phase 1a
│   │   ├── <NarratorVoicePanel />    Voice picker + modulation; Phase 1b
│   │   ├── <CharactersPanel />       Read-only character list; Phase 1a (display-only)
│   │   └── <PreviewPanel />          Sample chapter listener; Phase 1b
│   ├── <StoryMap />                  /story/:storyId
│   │   ├── <StoryHeader />           Title, author, totals
│   │   ├── <ChapterPath />           SVG <path> connecting nodes
│   │   └── <ChapterNode />           Repeated per chapter
│   ├── <Reader />                    /read/:storyId
│   │   ├── <TranscriptSurface />     75% column — virtualized sentence list
│   │   │   ├── <Sentence />          Per-sentence component with seek affordance
│   │   │   └── <ChapterBoundary />   Soft "→ next chapter" affordance
│   │   ├── <ReaderRightColumn />     25% column
│   │   │   ├── <NarrationOrb />      Top 75% of right column
│   │   │   │   ├── <MuteToggle />
│   │   │   │   └── <EndButton />
│   │   │   └── <VoiceModulationPanel /> Bottom 25% of right column
│   │   ├── <ChapterRibbon />         Top-center pill, tap → Story Map
│   │   └── <ScrollSeekController />  Headless: IntersectionObserver + grace timer
│   └── <Settings />                  /settings
└── <Toaster />                       Calm, one-line, bottom-center
```

Note: the Reader's `<CaptionStrip>` from the original spec is gone — the `<TranscriptSurface>` *is* the captions, scaled up and made interactive. The old chapter beads are also gone; the `<ChapterRibbon>` is the only chapter affordance, tappable to return to the Story Map (with confirm-on-tap to prevent accidental exits mid-story).

Reusable primitives (under `apps/web/src/components/`):

- `<GlassCard>` — translucent panel with optional cursor-following sheen. Ported from `recall.ai/components/GlassCard.tsx`.
- `<RadiantButton>` — primary action button with soft glow ring on hover.
- `<AmbientParticles>` — slow-drifting floating motes, density configurable, GPU-cheap.
- `<TextEtched>` — gradient-clipped headline text matching `text-etched` class from recall.ai.
- `<Rail>` — horizontal scroll container with edge gradient masks and accessibility roles.
- `<StoryCard>` — cover + glow + progress bar; tap navigates to `/story/:id`.
- `<PhaseRow>` — used inside `<PreparingPanel>`: status circle, label, progress bar, ETA, summary count. Configurable per phase state (pending / active / done / failed).
- `<LiveLog>` — terminal-style log that subscribes to a Firestore subcollection limit-50 reverse-time query and renders with monospace timestamps + Playfair Italic story-flavored messages.
- `<VoicePicker>` — radio-style list of voices with per-row `▶ preview` button; preview audio plays inline on a small AudioContext (does not collide with main playback).

---

## 7. Design tokens

Lives in `apps/web/src/styles/tokens.css`. Single source of color, spacing, motion.

```css
:root {
  /* Background */
  --bg-deep: #030303;
  --bg-panel: rgba(8, 8, 10, 0.72);
  --bg-panel-hover: rgba(12, 12, 16, 0.85);

  /* Borders */
  --border-faint: rgba(255, 255, 255, 0.05);
  --border-soft: rgba(255, 255, 255, 0.08);
  --border-active: rgba(255, 255, 255, 0.15);

  /* Text */
  --text-primary: #f8fafc;
  --text-secondary: #cbd5e1;
  --text-narration: #e8dec8;       /* warm cream for captions */
  --text-mute: #64748b;

  /* Orb palette */
  --orb-gold-1: #f5c36e;
  --orb-gold-2: #b8893b;
  --orb-moonlight-1: #f0e9d6;
  --orb-moonlight-2: #c8c0a8;
  --orb-blue-1: #7ba7f0;
  --orb-blue-2: #4a6bb8;

  /* Motion */
  --ease-soft: cubic-bezier(0.22, 1, 0.36, 1);
  --duration-quick: 200ms;
  --duration-soft: 400ms;
  --duration-breath: 800ms;

  /* Typography */
  --font-prose: 'Inter', sans-serif;
  --font-narration: 'Playfair Display', serif;
  --font-mono: 'JetBrains Mono', monospace;
}
```

Tailwind config extends these via `theme.extend.colors` and custom keyframes. We do not use Tailwind's default color palette — it's too cool and corporate for bedtime.

---

## 8. Motion principles

| Element | Motion |
|---|---|
| Page transitions | 400ms ease-soft fade + 8px upward slide. No horizontal slides; they feel app-y. |
| Orb state change | 200ms color crossfade. Pulse rate eases over 600ms. |
| Caption sentence | 200ms fade-in, 200ms fade-out, no slide. |
| Top bar reveal/hide | 300ms ease-soft. |
| Library card hover | scale(1.02) over 250ms, glow opacity 0→1 over 400ms. |
| Particles | Drift at 12–24 px/s, opacity oscillation period 8–14s. |

**No bounce animations. No spring overshoots.** Children's apps default to playful springs; Narrio is meant to feel like settling into a story, not opening a toy.

---

## 9. Mobile-first considerations

Most bedtime reading happens on tablets and phones. Decisions:

- Reader screen targets 9:16 portrait and 4:3 landscape. Orb is centered at 38% of viewport height in portrait, 50% in landscape.
- Touch targets: minimum 44x44pt for pause/exit, 56x56pt for the orb (tappable to manually pause/resume).
- iOS Safari audio quirk: the AudioContext must be resumed on a user gesture. The first "play" tap unlocks it; we never auto-play.
- Battery-conscious: when the screen dims, we reduce orb frame rate to 24fps and stop particle drift. Audio continues uninterrupted.
- Wake lock: `navigator.wakeLock.request('screen')` while in Reader, released on pause or exit. Prevents the screen from sleeping mid-story.

---

## 10. Accessibility

- **Reduced motion**: `prefers-reduced-motion: reduce` disables orb pulsing (becomes a static color), particles, and page slides. Caption fades remain.
- **Captions are always on.** They are not a feature — they are the visual companion to the voice.
- **Screen reader**: the Reader sets `aria-live="polite"` on the caption strip. The orb has `aria-label="Story orb. Narrating."` updated by FSM state.
- **Color contrast**: caption text on dark bg measures 11:1. All UI text >= 4.5:1.
- **Mic permission**: if denied, the entire interruption path is gracefully disabled; narration still works. UI shows a single "tap to listen back" indicator that requests permission on tap.
