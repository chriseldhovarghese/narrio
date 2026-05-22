# Pixel SVG Animation Skill

Purpose: create animated pixel-art SVG covers that read as tiny game scenes, not static posters.

Use this skill when generating Narrio cover art as SVG.

## Core Contract

- Output one valid SVG document only.
- Use root `viewBox="0 0 1200 1800"` exactly, `xmlns="http://www.w3.org/2000/svg"`, `preserveAspectRatio="xMidYMid meet"`, and `shape-rendering="crispEdges"`.
- Keep the main subject centered inside the middle 70% of the portrait canvas. The UI may display the portrait art inside a wider card, so quiet edge background must still look intentional.
- Include a short `<title>` and `<desc>` that describe the animated scene.
- Do not use visible title text. The app overlays story titles separately.
- Do not use JavaScript, CSS animation, `@keyframes`, `foreignObject`, raster images, embedded fonts, external URLs, or event handlers.

## Visual Language

- Treat the cover as a 16-bit adventure-game scene.
- Build visible objects from `rect`, `polygon`, `polyline`, and simple `path` mosaics aligned to a 10px grid.
- Prefer blocky silhouettes, tile clusters, chunky highlights, and hard-edged shadows over smooth illustration.
- Use 3-5 named layers: `backdrop`, `midground`, `hero`, `prop`, `foreground`, `particles`.
- Make one readable primary action. A strong action beats a busy composition.
- Keep the silhouette readable at 180px tall.
- Use the requested palette. Avoid neon purple/blue glow, generic fantasy castles, glossy gradients, or realistic portrait rendering.

## Motion System

- Use SMIL only: `<animate>`, `<animateTransform>`, `<animateMotion>`, and `<set>`.
- Use 4-7 loops total:
  - One primary character/action loop, usually 0.8-2.4s.
  - One prop or physics loop, usually 0.8-2.4s when relevant.
  - One parallax/camera loop, 8-24s.
  - One particle/light loop, 3-12s.
  - Optional tiny sprite detail, 1-6s.
- Animate only `transform`, `opacity`, `fill`, and gradient `stop-color`/`offset` unless a local sprite frame genuinely needs a discrete visibility switch.
- First and last values should match for seamless loops unless using a closed motion path.
- Use `calcMode="discrete"` for sprite frame swaps.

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

## Composition Checklist

- Is the action clear without reading the title?
- Does at least one character or prop move in a story-specific way?
- Are there visible sprite frames, not only ambient twinkles?
- Are the main forms pixelated and grid-aligned?
- Does the cover still work if the animation is paused?
- Does the art still look intentional when placed in a wider landscape card with `object-fit: contain`?

## Output Budget

- Target 10-28 KB.
- Hard ceiling: 50 KB.
- Reuse `<symbol>` and grouped shapes when possible.
- Compact whitespace and avoid repeated long coordinates.
