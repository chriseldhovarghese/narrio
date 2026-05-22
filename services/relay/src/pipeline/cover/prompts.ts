import type { Mood } from "@narrio/shared";

const MOOD_PALETTES: Record<Mood, { mood: string; colors: string[] }> = {
  cozy:      { mood: "cozy, warm, candlelight, golden hour",                   colors: ["#3a261a", "#d9a441", "#ffe1a8", "#a85e2a"] },
  dramatic:  { mood: "high contrast, theatrical, deep shadows, moonlit",        colors: ["#0e0f14", "#3f1c5d", "#d14f3f", "#e6e2dc"] },
  whispered: { mood: "soft, ethereal, mist over water, sleepy",                 colors: ["#1e272a", "#4a6c70", "#8fc4bf", "#e6f1ef"] },
  bedtime:   { mood: "calm, lullaby, deep blue twilight, gentle stars",         colors: ["#10162c", "#2a356c", "#b8a7ff", "#f5f2ff"] },
  playful:   { mood: "bright, mischievous, cartoonish, sun-drenched",           colors: ["#1f4031", "#f2c94c", "#ff8b6b", "#fff3d6"] },
  ominous:   { mood: "tense, foreboding, fog, lone silhouette",                 colors: ["#0a0d10", "#283036", "#6a3a3a", "#cfd2d4"] },
  warm:      { mood: "amber, hearth, embers, comforting",                       colors: ["#2c1a14", "#9e3f1e", "#f2a45d", "#fff3e8"] },
  calm:      { mood: "open sky, quiet sea, mineral blues, breathing",           colors: ["#0f1f27", "#3c6878", "#80c7d8", "#edf9fc"] },
  neutral:   { mood: "modern editorial, low saturation, restrained",            colors: ["#181c20", "#3a4046", "#aeb6c2", "#f4f6f8"] }
};

export interface BuildCoverPromptInput {
  title: string;
  synopsis: string;
  mood: Mood;
  ageRange?: string;
}

const SYSTEM_RULES = `You are an SVG illustration agent. You produce a single, animated SVG poster for a children's-storytelling app.

OUTPUT RULES (STRICT):
- Output ONE valid SVG document and nothing else. No markdown fences, no commentary, no JSON.
- viewBox: "0 0 1200 1800" (portrait 2:3, exact).
- xmlns="http://www.w3.org/2000/svg" on the root <svg>.
- Allowed elements only: svg, defs, g, rect, circle, ellipse, line, polyline, polygon, path, linearGradient, radialGradient, stop, animate, animateTransform, animateMotion, set, filter, feGaussianBlur, feColorMatrix, feBlend, feOffset, feFlood, feMerge, feMergeNode, mask, clipPath, use, symbol, style, title, desc.
- BANNED: <script>, <foreignObject>, <image>, <iframe>, <video>, <audio>, on* event handlers, href/xlink:href to external URLs, raster bitmaps, embedded fonts.
- No text labels of the story title — the UI overlays the title separately.

DESIGN RULES:
- Treat the SVG as a poster: clear silhouette read at thumbnail size, then richer detail closer up.
- Build the scene from primitive shapes and gradients only. Suggest the setting and mood, do not depict explicit characters.
- Atmosphere first: depth via 2–4 stacked layers, subtle particles, gradient fog, soft glow.
- Avoid AI-cliche fingerprints: no obvious "Inter font preview", no neon outlines, no swirly purple/blue glow, no over-saturated mesh gradients. Stick to the assigned palette.

ANIMATION RULES:
- 1–3 ambient loops, each 12–30 seconds long, repeatCount="indefinite".
- Use SMIL (animate / animateTransform / animateMotion) — never CSS keyframes, never <style> with @keyframes.
- Animate transform / opacity / offset only. NEVER animate width/height/x/y on top-level layers.
- Animation should be slow and serene — drifting, breathing, twinkling, not jittery.

FILE BUDGET:
- Target 6–14 KB. Hard ceiling: 50 KB.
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
    `- Mood: ${input.mood} — ${palette.mood}`,
    `- ${ageLine}`,
    `- Palette (use exactly these hues; rough proportions: deepest 45%, secondary 25%, highlight 20%, accent 10%): ${palette.colors.join(", ")}`,
    "",
    "Return only the SVG document."
  ].join("\n");
}

export function paletteForMood(mood: Mood): string[] {
  return MOOD_PALETTES[mood]?.colors ?? MOOD_PALETTES.neutral.colors;
}
