/**
 * Lightweight allowlist sanitizer for LLM-generated SVG. We only render covers
 * through <img src="..."> elements (browsers DO NOT execute scripts in
 * `<img>`-loaded SVG), so the threat surface is small. The sanitizer still
 * strips known-dangerous patterns to keep output clean and safe-by-default.
 *
 * NOT a full SVG security solution; do not use the result with
 * `dangerouslySetInnerHTML`.
 */

const SCRIPT_BLOCK = /<script\b[^>]*>[\s\S]*?<\/script>/gi;
const FOREIGN_OBJECT_BLOCK = /<foreignObject\b[^>]*>[\s\S]*?<\/foreignObject>/gi;
const STYLE_URL = /url\s*\(\s*(["']?)\s*(?:javascript|data):[^)]*\1\s*\)/gi;
const CSS_ANIMATION_STYLE_BLOCK = /<style\b[^>]*>[\s\S]*?(?:@keyframes|@import|\banimation(?:-name|-duration|-timing-function|-iteration-count|-direction|-delay|-fill-mode|-play-state)?\s*:)[\s\S]*?<\/style>/gi;
const CSS_ANIMATION_STYLE_ATTR = /\sstyle\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi;
const EVENT_HANDLER_ATTR = /\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi;
const EXTERNAL_REF_ATTR = /\s(?:href|xlink:href)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi;
const CDATA = /<!\[CDATA\[[\s\S]*?\]\]>/g;
const COMMENT = /<!--[\s\S]*?-->/g;
const FORBIDDEN_TAGS = [
  "audio",
  "embed",
  "filter",
  "feGaussianBlur",
  "iframe",
  "image",
  "object",
  "video"
];

export interface SanitizeOptions {
  /** Override max-byte limit for the cleaned SVG. Default 65_536 (64 KiB). */
  maxBytes?: number;
}

export interface SanitizeResult {
  svg: string;
  bytes: number;
  dropped: string[];
}

export class SvgSanitizeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SvgSanitizeError";
  }
}

export function sanitizeCoverSvg(raw: string, options: SanitizeOptions = {}): SanitizeResult {
  const maxBytes = options.maxBytes ?? 65_536;
  const dropped: string[] = [];

  let current = raw.trim();
  current = stripFences(current);
  current = current.replace(COMMENT, () => {
    dropped.push("comment");
    return "";
  });
  current = current.replace(CDATA, () => {
    dropped.push("cdata");
    return "";
  });
  current = current.replace(SCRIPT_BLOCK, () => {
    dropped.push("script");
    return "";
  });
  current = current.replace(FOREIGN_OBJECT_BLOCK, () => {
    dropped.push("foreignObject");
    return "";
  });
  current = current.replace(STYLE_URL, () => {
    dropped.push("style-url");
    return "url(#none)";
  });
  current = current.replace(CSS_ANIMATION_STYLE_BLOCK, () => {
    dropped.push("css-animation-style");
    return "";
  });
  current = current.replace(CSS_ANIMATION_STYLE_ATTR, (match) => {
    if (!/\banimation(?:-name|-duration|-timing-function|-iteration-count|-direction|-delay|-fill-mode|-play-state)?\s*:/iu.test(match)) {
      return match;
    }
    dropped.push("css-animation-attr");
    return "";
  });
  current = current.replace(EVENT_HANDLER_ATTR, () => {
    dropped.push("event-handler");
    return "";
  });
  current = current.replace(EXTERNAL_REF_ATTR, (match) => {
    const value = match.match(/=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/u);
    const text = value?.[2] ?? value?.[3] ?? value?.[4] ?? "";
    // Allow only same-document anchor references (e.g. "#g1") inside <use>.
    if (text.startsWith("#")) return match;
    dropped.push("external-href");
    return "";
  });

  for (const tag of FORBIDDEN_TAGS) {
    const block = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}>`, "gi");
    current = current.replace(block, () => {
      dropped.push(tag);
      return "";
    });
    const self = new RegExp(`<${tag}\\b[^>]*?/\\s*>`, "gi");
    current = current.replace(self, () => {
      dropped.push(`${tag}-self`);
      return "";
    });
  }

  const svgOpen = current.indexOf("<svg");
  const svgClose = current.lastIndexOf("</svg>");
  if (svgOpen === -1 || svgClose === -1 || svgClose <= svgOpen) {
    throw new SvgSanitizeError("Output is missing a top-level <svg> element.");
  }
  current = current.slice(svgOpen, svgClose + "</svg>".length);

  if (!current.includes("xmlns")) {
    current = current.replace(/<svg\b/u, '<svg xmlns="http://www.w3.org/2000/svg"');
  }

  current = enforceRootSvgContract(current);

  const bytes = Buffer.byteLength(current, "utf8");
  if (bytes > maxBytes) {
    throw new SvgSanitizeError(`SVG too large: ${bytes} > ${maxBytes} bytes.`);
  }

  return { svg: current, bytes, dropped };
}

function enforceRootSvgContract(input: string): string {
  const root = input.match(/<svg\b[^>]*>/iu)?.[0];
  if (!root) {
    throw new SvgSanitizeError("Output is missing a top-level <svg> element.");
  }

  const viewBox = root.match(/\sviewBox\s*=\s*("([^"]*)"|'([^']*)')/u);
  const viewBoxValue = (viewBox?.[2] ?? viewBox?.[3] ?? "").trim().replace(/\s+/gu, " ");
  if (viewBoxValue !== "0 0 1600 900") {
    throw new SvgSanitizeError(`SVG root viewBox must be exactly "0 0 1600 900"; got "${viewBoxValue || "missing"}".`);
  }

  let next = input;
  if (!/\spreserveAspectRatio\s*=/iu.test(root)) {
    next = next.replace(/<svg\b/u, '<svg preserveAspectRatio="xMidYMid slice"');
  }
  if (!/\sshape-rendering\s*=/iu.test(root)) {
    next = next.replace(/<svg\b/u, '<svg shape-rendering="crispEdges"');
  }
  return next;
}

function stripFences(input: string): string {
  if (!input.includes("```")) return input;
  const match = input.match(/```(?:svg|xml)?\s*([\s\S]*?)```/i);
  return match?.[1]?.trim() ?? input;
}
