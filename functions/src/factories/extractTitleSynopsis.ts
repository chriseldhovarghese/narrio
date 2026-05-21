import {
  parseNmd,
  stripNarrioDirectives,
  type AgeRange,
  type Mood,
  type NmdDocument
} from "@narrio/shared";

export interface ExtractedStoryMetadata {
  title: string;
  synopsis: string;
  tags: string[];
  mood: Mood;
  ageRange: AgeRange;
}

const FALLBACK_TITLE = "Untitled Story";
const FALLBACK_SYNOPSIS = "A newly generated Narrio story.";
const VALID_AGE_RANGES = new Set<AgeRange>(["3-5", "5-7", "7-9", "9-12", "12+", "all"]);
const MOOD_MAP: Record<string, Mood> = {
  cozy: "cozy",
  dramatic: "dramatic",
  whispered: "whispered",
  bedtime: "bedtime",
  playful: "playful",
  ominous: "ominous",
  warm: "warm",
  calm: "calm",
  neutral: "neutral"
};

export function extractTitleSynopsis(nmd: string, fallbackTitle = FALLBACK_TITLE): ExtractedStoryMetadata {
  const frontmatter = parseLooseFrontmatter(nmd);
  const parsed = parseNmdSafely(nmd);
  const title = firstNonEmpty(frontmatter.title, parsed?.frontmatter.title, fallbackTitle, FALLBACK_TITLE);
  const synopsis = firstNonEmpty(
    frontmatter.synopsis,
    frontmatter.summary,
    summarizeNmd(nmd, parsed),
    FALLBACK_SYNOPSIS
  );

  return {
    title,
    synopsis,
    tags: parseTags(frontmatter.tags, parsed),
    mood: normalizeMood(frontmatter.mood ?? parsed?.frontmatter.defaultMood),
    ageRange: normalizeAgeRange(frontmatter.ageRange ?? parsed?.frontmatter.ageRange)
  };
}

function parseNmdSafely(nmd: string): NmdDocument | null {
  try {
    return parseNmd(nmd);
  } catch {
    return null;
  }
}

function parseLooseFrontmatter(nmd: string): Record<string, string> {
  const match = nmd.replace(/\r\n/g, "\n").match(/^---\n([\s\S]*?)\n---/u);
  if (!match?.[1]) return {};

  const values: Record<string, string> = {};
  for (const line of match[1].split("\n")) {
    const separatorIndex = line.indexOf(":");
    if (separatorIndex === -1) continue;
    const key = line.slice(0, separatorIndex).trim();
    const value = line.slice(separatorIndex + 1).trim();
    if (key && value) values[key] = trimQuotes(value);
  }
  return values;
}

function summarizeNmd(nmd: string, parsed: NmdDocument | null): string {
  const firstParagraph = parsed?.chapters
    .flatMap((chapter) => chapter.blocks)
    .find((block) => block.raw.trim())?.raw;
  const text = stripNarrioDirectives(firstParagraph ?? nmd)
    .replace(/^---\n[\s\S]*?\n---/u, "")
    .replace(/^# .+$/gmu, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!text) return "";
  return truncateAtWord(text, 280);
}

function parseTags(value: string | undefined, parsed: NmdDocument | null): string[] {
  const explicit = (value ?? "")
    .split(",")
    .map((tag) => normalizeTag(tag))
    .filter(Boolean);
  const chapterTags = parsed?.chapters.map((chapter) => normalizeTag(chapter.heading)).filter(Boolean) ?? [];
  return Array.from(new Set([...explicit, ...chapterTags])).slice(0, 8);
}

function normalizeTag(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9 ]/gu, "")
    .replace(/\s+/g, "-")
    .slice(0, 32);
}

function normalizeMood(value: string | undefined): Mood {
  if (!value) return "neutral";
  return MOOD_MAP[value.trim().toLowerCase()] ?? "neutral";
}

function normalizeAgeRange(value: string | undefined): AgeRange {
  if (!value) return "all";
  const trimmed = value.trim() as AgeRange;
  return VALID_AGE_RANGES.has(trimmed) ? trimmed : "all";
}

function firstNonEmpty(...values: Array<string | undefined>): string {
  for (const value of values) {
    const trimmed = value?.trim() ?? "";
    if (trimmed) return trimmed;
  }
  return "";
}

function truncateAtWord(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  const truncated = value.slice(0, maxLength - 1);
  const lastSpace = truncated.lastIndexOf(" ");
  return `${truncated.slice(0, lastSpace > 120 ? lastSpace : truncated.length).trim()}...`;
}

function trimQuotes(value: string): string {
  return value.replace(/^["']|["']$/gu, "");
}
