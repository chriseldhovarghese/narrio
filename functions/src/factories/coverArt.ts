import type { CoverArtRequest, CoverArtResult, Mood } from "@narrio/shared";
import {
  generateAnimatedCoverSvg,
  type CoverArtAgentInput,
  type CoverArtAgentOptions,
  type CoverArtAgentResult
} from "@narrio/relay/pipeline";

export interface DefaultCoverArtOptions {
  bucket?: CoverBucket;
  now?: () => Date;
}

export interface StoryCoverArtOptions extends DefaultCoverArtOptions {
  animatedGenerator?: (
    input: CoverArtAgentInput,
    options?: CoverArtAgentOptions
  ) => Promise<CoverArtAgentResult>;
}

export interface RenderedDefaultCover {
  svg: string;
  storagePath: string;
  contentType: "image/svg+xml";
}

interface CoverPalette {
  background: string;
  accent: string;
  text: string;
}

interface CoverFile {
  save(
    body: string,
    options: {
      contentType: string;
      resumable: false;
      metadata: { cacheControl: string };
    }
  ): Promise<unknown>;
  publicUrl?: () => string;
  getSignedUrl?: (config: {
    action: "read";
    expires: string | number | Date;
  }) => Promise<[string]>;
}

interface CoverBucket {
  file(path: string): CoverFile;
}

const PALETTES: Record<Mood, CoverPalette> = {
  cozy: { background: "#45331f", accent: "#d9a441", text: "#fff7e6" },
  dramatic: { background: "#202632", accent: "#d14f3f", text: "#f8f4ee" },
  whispered: { background: "#2f3d3f", accent: "#8fc4bf", text: "#f3fbfa" },
  bedtime: { background: "#242944", accent: "#b8a7ff", text: "#f5f2ff" },
  playful: { background: "#263d2f", accent: "#f2c94c", text: "#fff9df" },
  ominous: { background: "#1f2427", accent: "#7c8a92", text: "#edf2f4" },
  warm: { background: "#55342c", accent: "#f2a45d", text: "#fff3e8" },
  calm: { background: "#263b46", accent: "#80c7d8", text: "#edf9fc" },
  neutral: { background: "#30343b", accent: "#aeb6c2", text: "#f4f6f8" }
};

export function renderDefaultCoverArt(request: CoverArtRequest): RenderedDefaultCover {
  const mood = request.mood ?? "neutral";
  const palette = PALETTES[mood] ?? PALETTES.neutral;
  const initial = getInitial(request.title);
  const title = escapeXml(request.title.trim() || "Untitled Story");
  const storagePath = `covers/${request.uid}/${request.storyId}.svg`;

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" shape-rendering="crispEdges" role="img" aria-label="${title} cover">`,
    `  <title>${title}</title>`,
    `  <desc>Wide pixel-art fallback cover for ${title}</desc>`,
    "  <defs>",
    `    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">`,
    `      <stop offset="0%" stop-color="${palette.background}"/>`,
    `      <stop offset="100%" stop-color="${palette.accent}"/>`,
    "    </linearGradient>",
    "    <pattern id=\"tiles\" width=\"80\" height=\"80\" patternUnits=\"userSpaceOnUse\">",
    `      <rect width="40" height="40" fill="${palette.text}" opacity="0.025"/>`,
    `      <rect x="40" y="40" width="40" height="40" fill="${palette.text}" opacity="0.03"/>`,
    "    </pattern>",
    "  </defs>",
    `  <rect width="1600" height="900" fill="url(#bg)"/>`,
    `  <rect width="1600" height="900" fill="url(#tiles)"/>`,
    `  <rect x="1040" y="120" width="280" height="280" fill="${palette.text}" opacity="0.10"/>`,
    `  <rect x="1110" y="190" width="140" height="140" fill="${palette.text}" opacity="0.12"/>`,
    `  <rect x="180" y="660" width="340" height="90" fill="${palette.text}" opacity="0.09"/>`,
    `  <rect x="260" y="590" width="180" height="70" fill="${palette.text}" opacity="0.10"/>`,
    `  <text x="800" y="575" text-anchor="middle" font-family="Georgia, serif" font-size="390" font-weight="700" fill="${palette.text}">${escapeXml(initial)}</text>`,
    "</svg>"
  ].join("\n");

  return {
    svg,
    storagePath,
    contentType: "image/svg+xml"
  };
}

export async function createDefaultCoverArt(
  request: CoverArtRequest,
  options: DefaultCoverArtOptions = {}
): Promise<CoverArtResult> {
  const rendered = renderDefaultCoverArt(request);
  return persistCoverSvg(rendered, options, "default-gradient");
}

export async function createStoryCoverArt(
  request: CoverArtRequest,
  options: StoryCoverArtOptions = {}
): Promise<CoverArtResult> {
  const generator = options.animatedGenerator ?? generateAnimatedCoverSvg;
  try {
    const generated = await generator({
      storyId: request.storyId,
      title: request.title,
      synopsis: request.synopsis ?? "",
      ...(request.mood ? { mood: request.mood } : {}),
      ...(request.ageRange ? { ageRange: request.ageRange } : {})
    });
    return await persistCoverSvg(
      {
        svg: generated.svg,
        storagePath: `covers/${request.uid}/${request.storyId}.svg`,
        contentType: "image/svg+xml"
      },
      options,
      "animated-svg"
    );
  } catch (caught) {
    console.warn("Animated cover generation failed; using default cover.", {
      storyId: request.storyId,
      error: caught instanceof Error ? caught.message : String(caught)
    });
    return createDefaultCoverArt(request, options);
  }
}

async function persistCoverSvg(
  rendered: RenderedDefaultCover,
  options: DefaultCoverArtOptions,
  generator: CoverArtResult["generator"]
): Promise<CoverArtResult> {
  if (!options.bucket) {
    return {
      imageUrl: svgToDataUri(rendered.svg),
      storagePath: rendered.storagePath,
      generator,
      inline: true
    };
  }

  const file = options.bucket.file(rendered.storagePath) as CoverFile;
  await file.save(rendered.svg, {
    contentType: rendered.contentType,
    resumable: false,
    metadata: {
      cacheControl: "public, max-age=31536000, immutable"
    }
  });

  const imageUrl = await resolveCoverUrl(file, options.now?.() ?? new Date()).catch(() =>
    svgToDataUri(rendered.svg)
  );
  return {
    imageUrl,
    storagePath: rendered.storagePath,
    generator,
    inline: imageUrl.startsWith("data:")
  };
}

function getInitial(title: string): string {
  const match = title.trim().match(/[A-Za-z0-9]/u);
  return (match?.[0] ?? "N").toUpperCase();
}

function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

async function resolveCoverUrl(
  file: Pick<CoverFile, "publicUrl" | "getSignedUrl">,
  now: Date
): Promise<string> {
  if (file.getSignedUrl) {
    const expires = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);
    const [url] = await file.getSignedUrl({ action: "read", expires });
    return url;
  }
  if (file.publicUrl) return file.publicUrl();

  return "";
}
