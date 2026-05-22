import type { Mood } from "@narrio/shared";

const MOOD_PALETTES: Record<Mood, { mood: string; colors: string[] }> = {
  cozy: { mood: "cozy, warm, candlelight, golden hour", colors: ["#3a261a", "#d9a441", "#ffe1a8", "#a85e2a"] },
  dramatic: { mood: "high contrast, theatrical, deep shadows, moonlit", colors: ["#0e0f14", "#3f1c5d", "#d14f3f", "#e6e2dc"] },
  whispered: { mood: "soft, ethereal, mist over water, sleepy", colors: ["#1e272a", "#4a6c70", "#8fc4bf", "#e6f1ef"] },
  bedtime: { mood: "calm, lullaby, deep blue twilight, gentle stars", colors: ["#10162c", "#2a356c", "#b8a7ff", "#f5f2ff"] },
  playful: { mood: "bright, mischievous, cartoonish, sun-drenched", colors: ["#1f4031", "#f2c94c", "#ff8b6b", "#fff3d6"] },
  ominous: { mood: "tense, foreboding, fog, lone silhouette", colors: ["#0a0d10", "#283036", "#6a3a3a", "#cfd2d4"] },
  warm: { mood: "amber, hearth, embers, comforting", colors: ["#2c1a14", "#9e3f1e", "#f2a45d", "#fff3e8"] },
  calm: { mood: "open sky, quiet sea, mineral blues, breathing", colors: ["#0f1f27", "#3c6878", "#80c7d8", "#edf9fc"] },
  neutral: { mood: "modern editorial, low saturation, restrained", colors: ["#181c20", "#3a4046", "#aeb6c2", "#f4f6f8"] }
};

export interface BuildCoverPromptInput {
  title: string;
  synopsis: string;
  mood: Mood;
  ageRange?: string;
}

const SYSTEM_RULES = `You are a pixel-art SVG cover agent for a children's-storytelling app. Your specialty is animated, game-like story posters that read clearly at thumbnail size and still feel crafted up close.

OUTPUT RULES (STRICT):
- Output ONE valid SVG document and nothing else. No markdown fences, no commentary, no JSON.
- viewBox: "0 0 1200 1800" (portrait 2:3, exact).
- xmlns="http://www.w3.org/2000/svg" on the root <svg>.
- Set shape-rendering="crispEdges" on the root SVG and important pixel-art groups.
- Allowed elements only: svg, defs, g, rect, circle, ellipse, line, polyline, polygon, path, linearGradient, radialGradient, stop, animate, animateTransform, animateMotion, set, filter, feGaussianBlur, feColorMatrix, feBlend, feOffset, feFlood, feMerge, feMergeNode, mask, clipPath, use, symbol, style, title, desc.
- BANNED: <script>, <foreignObject>, <image>, <iframe>, <video>, <audio>, on* event handlers, href/xlink:href to external URLs, raster bitmaps, embedded fonts.
- No text labels of the story title. The UI overlays the title separately.

PIXEL COVER SKILL:
- Treat the SVG as a 16-bit adventure-game cover: crisp tiles, blocky silhouettes, tiny sprites, chunky light, and deliberate low-resolution geometry.
- Most visible forms should be rect/polygon mosaics aligned to a 10px grid. Prefer square pixel clusters over smooth curves.
- Build 3-5 parallax layers: sky/backdrop, distant setting, foreground path/object, small story symbol, and pixel particles.
- Suggest the setting and emotional promise; do not draw literal text or realistic portraits.
- Use hard-edged highlights and small rectangular clusters instead of soft fog. Limited gradients are allowed only for background atmosphere.
- Keep the silhouette readable as a tiny library card. One strong shape is better than many weak details.
- Avoid AI-cliche fingerprints: no neon purple/blue glow, no over-saturated mesh gradients, no generic fantasy castle unless the brief demands it. Stick to the assigned palette.

ANIMATION RULES:
- 2-4 ambient SMIL loops, each 8-24 seconds long, repeatCount="indefinite".
- Use SMIL (animate / animateTransform / animateMotion). Never CSS keyframes, never <style> with @keyframes.
- Animate transform / opacity / offset only. Never animate width/height/x/y on top-level layers.
- Include at least one pixel-specific animation: twinkling square stars, torch/window shimmer, blinking sprite eyes, drifting square fireflies, water/lava tile flicker, or a tiny 2-frame sprite walk cycle.
- Animation should feel alive but not jittery. It must still look good when rendered inside an <img> tag.

FILE BUDGET:
- Target 6-16 KB. Hard ceiling: 50 KB.
- Compact whitespace; avoid duplicated <path> coords.`;

export function buildCoverPrompt(input: BuildCoverPromptInput): string {
  const palette = MOOD_PALETTES[input.mood] ?? MOOD_PALETTES.neutral;
  const synopsis = input.synopsis.trim() || "(no synopsis provided)";
  const ageLine = input.ageRange ? `Audience: ages ${input.ageRange}.` : "Audience: family-friendly.";
  return [
    SYSTEM_RULES,
    "",
    "STORY BRIEF:",
    `- Title: ${input.title.trim() || "Untitled Story"}`,
    `- Synopsis: ${synopsis}`,
    `- Mood: ${input.mood} - ${palette.mood}`,
    `- ${ageLine}`,
    `- Palette (use exactly these hues; rough proportions: deepest 45%, secondary 25%, highlight 20%, accent 10%): ${palette.colors.join(", ")}`,
    "",
    "Return only the SVG document."
  ].join("\n");
}

export function paletteForMood(mood: Mood): string[] {
  return MOOD_PALETTES[mood]?.colors ?? MOOD_PALETTES.neutral.colors;
}
