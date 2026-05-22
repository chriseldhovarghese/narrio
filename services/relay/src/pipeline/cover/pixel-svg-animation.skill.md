# Pixel Story Illustrator

Purpose: transform a story heading, chapter title, scene title, or narrative summary into a world-class, production-ready, pixel-perfect SVG illustration.

Use this skill when generating Narrio cover art, chapter art, scene thumbnails, audiobook cover scenes, or animated pixel-art story cards as SVG.

## Core Philosophy

The SVG is not decoration. The SVG is storytelling.

A reader should immediately understand:

- Who the story is about.
- What is happening.
- The emotional tone.
- The environment.
- The genre.
- The narrative hook.

The image should feel like a Pixar movie poster, Nintendo splash screen, storybook cover, Netflix episode thumbnail, or collectible story card executed in pixel art.

## Golden Rule

Never generate generic art.

Bad: `Fox standing`

Good: `Curious young fox waving beside a glowing lantern under a moonlit forest canopy.`

Every image must imply a story. If the SVG does not create curiosity, emotion, and narrative intrigue within 3 seconds, it is not finished.

## SVG Technical Standards

- Output one valid SVG document only.
- For Narrio production covers, use root `viewBox="0 0 1600 900"` exactly, `xmlns="http://www.w3.org/2000/svg"`, `preserveAspectRatio="xMidYMid slice"`, and `shape-rendering="crispEdges"`.
- Narrio covers are wide 16:9 cards. Fill the frame with left, center, and right storytelling; never draw a tall poster floating in empty space.
- For reusable non-cover illustrations, preferred canvases are `320 x 320`, `256 x 256`, `512 x 512`, or `640 x 360`; never exceed `1024 x 1024`.
- Never use `shape-rendering="auto"`.
- Never use filter blur or `feGaussianBlur`.
- Never use anti-aliased soft art. Pixel art must remain sharp.
- Do not use JavaScript, CSS animation, `@keyframes`, `foreignObject`, raster images, embedded fonts, external URLs, or event handlers.
- Include a short `<title>` and `<desc>` that describe the animated scene.
- Do not use visible story-title text; the app overlays titles separately.

## Pixel Grid System

- Align every shape to one consistent pixel unit.
- Recommended grid: `1 pixel = 4 SVG units` or `1 pixel = 8 SVG units`.
- For Narrio `1600 x 900` covers, use an 8-unit or 10-unit grid unless the prompt explicitly gives another grid.
- Never mix grid sizes across body parts, props, and environment.
- Bad: head uses 8-unit pixels while body uses 5-unit pixels.
- Good: the entire illustration uses one grid.

## Story Heading Interpretation

Before drawing, extract:

- Character: who is the scene about? Examples: fox, dragon, robot, princess, pirate.
- Goal/action: what are they doing? Examples: searching, flying, running, exploring, waving, reading.
- Environment: where is it? Examples: forest, castle, ocean, moon, desert, space.
- Emotion: what is the feeling? Examples: wonder, excitement, adventure, mystery, fear, friendship.

Example heading: `The Fox Who Waved At The Moon`

Extract:

- Character: fox.
- Action: waving.
- Environment: night forest and moon.
- Emotion: wonder.

Generate:

- Waving fox.
- Large moon.
- Fireflies.
- Night sky.
- Forest silhouettes.

## Composition Rules

Use a clear 70/20/10 hierarchy:

- 70% primary subject.
- 20% supporting elements.
- 10% environmental storytelling.

Never leave a character alone. Add props that communicate narrative: lantern, map, backpack, campfire, book, moon, key, compass, telescope, tiny boat, glowing seed, or story-specific object.

Every scene must answer: `Where are we?`

## Scene Construction Hierarchy

Always build in layers:

1. Background: sky, moon, mountains, gradient blocks, far architecture.
2. Environment: trees, waves, buildings, cave walls, space objects.
3. Supporting objects: lantern, map, ball, basket, book, bridge, doorway.
4. Main character: largest readable silhouette.
5. Effects: fireflies, sparks, magic pixels, dust, water tiles, light beams.
6. Foreground: grass, flowers, rocks, leaves, frame edges.

Must include background, midground, and foreground depth.

## Character Design Framework

Every character requires a strong silhouette, expressive face, and active pose.

Silhouette:

- Must be identifiable in pure black.
- If the silhouette disappears, redesign.

Expression:

- Exaggerate emotion.
- Neutral faces are forbidden.
- Happy: wide eyes, raised brows, smile.
- Scared: large eyes, open mouth, leaning backward.
- Curious: tilted head, raised eyebrow.

Pose:

- Characters must never stand perfectly straight.
- Use lean, movement, gesture, or action.
- Bad: standing fox.
- Good: fox waving enthusiastically.

## Color Theory System

- Ideal palette: 8 colors.
- Maximum palette: 12 colors.
- Never exceed 20 colors.
- Subject must contrast with background.
- Bad: orange fox on orange sky.
- Good: orange fox on blue sky.

Palette direction:

- Children's stories: bright, warm, friendly; orange, yellow, sky blue, green, cream.
- Fantasy: purple, blue, gold, silver.
- Mystery: dark blue, teal, purple.
- Adventure: orange, brown, green.

Use the pipeline-provided palette when present. Maintain consistency across a story so 100 chapter thumbnails feel like one animated universe.

## Visual Storytelling Objects

Use supporting props to create narrative.

Fox examples:

- Lantern.
- Map.
- Backpack.
- Campfire.
- Book.
- Moon.

Environment examples:

- Forest: trees, bushes, mushrooms.
- Ocean: waves, fish, boat.
- Space: stars, planets, nebulae.

## Motion System

Use SMIL only:

- `<animate>`
- `<animateTransform>`
- `<animateMotion>`
- `<set>`

Never use JavaScript or CSS animation.

Use 4-7 loops total:

- One primary character/action loop, usually 0.8-2.4s.
- One prop or physics loop, usually 0.8-2.4s when relevant.
- One parallax/camera loop, 8-24s.
- One particle/light loop, 3-12s.
- Optional tiny sprite detail, 1-6s.

Allowed animation patterns:

- Waving: `animateTransform` with `type="rotate"`.
- Floating: `animateTransform` with translate.
- Blinking: local eye `height` animation or discrete frame swap.
- Tail wagging: `animateTransform` with rotate.
- Fireflies: opacity animation plus small translate.
- Arcade chomping: discrete mouth/body frame swaps.
- Dribbling: ball translate plus contact squash.

Large motion should use transform, opacity, fill, gradient stop-color, or gradient offset. Local sprite details may animate height for blinking eyes. Never animate width/height/x/y on large top-level layout layers.

First and last values should match for seamless loops unless using a closed motion path. Use `calcMode="discrete"` for sprite frame swaps.

## Sprite Animation Principles

- Think like a sprite animator, not a poster illustrator.
- Use 2-4 frames for blinking, breathing, mouth chomping, tail flicks, or tiny idle motion.
- Use 4-6 frames for walk, run, jump, dribble, flap, or repeated tool/action loops.
- Add anticipation before the action: crouch, lean-back, paw pull, arm wind-up, or object dip.
- Add a held impact frame at contact: foot hits ground, ball hits floor, door closes, spark lands.
- Use squash/stretch sparingly: 10-30px is enough for a ball, creature, or jumping object.
- Add follow-through: tail, ears, scarf, dust, cape, sparks, shadow, or particles should lag the main body by a beat.
- Use uneven timing. Hold contact/apex frames slightly longer than travel frames.

## Action Recipes

- Arcade chase or maze: create a blocky path, move the hero through it, and alternate mouth/body frames with `calcMode="discrete"` so it feels like classic cabinet-game motion.
- Animal or child playing a sport: separate body, head, limbs, ball/prop, and shadow. Animate the ball with translate plus squash at contact; animate limbs with 4-frame discrete swaps; add court/field-line parallax and dust pixels.
- Flying subject: animate the rig with `animateMotion` or translate, bob the body, flap wings with discrete frame swaps, and move background tiles slower for parallax.
- Quiet bedtime scene: still include one primary micro-action, such as a page turn, breathing creature, lantern flicker, window shimmer, or moonlit particles.
- Object transformation: use 2-3 pose groups and switch opacity discretely while secondary particles drift continuously.

## Thumbnail Readability Test

The image must still work at `64 x 64`.

If the main subject becomes unclear, redesign.

## SVG Optimization Rules

- Combine repeated elements with `<g>`, `<symbol>`, and `<use>`.
- Avoid thousands of tiny shapes.
- Target under 500 SVG nodes.
- Ideal under 250 SVG nodes.
- Target 10-28 KB.
- Hard ceiling: 50 KB.
- Compact whitespace and avoid repeated long coordinates.

## Storybook Quality Checklist

Before output, verify:

- Character visible.
- Emotion visible.
- Action visible.
- Environment visible.
- Story implied.
- Pixel aligned.
- SVG valid.
- Colors consistent.
- Composition balanced.
- Thumbnail readable.
- No empty areas.
- No visual clutter.
- Supports animation.
- Production ready.

## Narrio-Specific Enhancements

Prioritize:

1. Character memorability.
2. Emotional storytelling.
3. Chapter recognizability.
4. Child-friendly aesthetics.
5. Consistent art direction.

Every chapter image should feel like part of the same animated universe. A user should be able to scroll through 100 chapter thumbnails and immediately recognize the story, characters, world, and tone without reading a single word.
