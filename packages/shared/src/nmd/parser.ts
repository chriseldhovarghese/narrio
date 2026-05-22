import {
  NMD_REQUIRED_FRONTMATTER_FIELDS,
  NMD_SENTENCE_BREAK,
  classifyDirective,
  isNmdMood,
  isValidDirectiveName,
  type NmdChapter,
  type NmdChapterMetadata,
  type NmdDirectiveNode,
  type NmdDocument,
  type NmdFrontmatter,
  type NmdInlineNode,
  type NmdMood,
  type NmdParagraphBlock
} from "./spec.js";

export function parseNmd(source: string): NmdDocument {
  const normalized = normalizeSource(source);
  const lines = normalized.split("\n");

  const { frontmatter, nextIndex } = parseFrontmatter(lines);
  const chapters = parseChapters(lines.slice(nextIndex));

  if (chapters.length === 0) {
    throw new Error("NMD must contain at least one chapter heading.");
  }

  return {
    frontmatter,
    chapters
  };
}

export function stripNarrioDirectives(source: string): string {
  return normalizeSource(source)
    .replace(/^\s*---\n[\s\S]*?\n---\n?/u, (match) => match)
    .replace(/^\{[^{}\n]*\}\n?/gmu, "")
    .replace(/\[[a-z][a-z0-9-]*(?:\s+[a-z0-9-]+)*(?::[^\]]+)?\]/giu, "")
    .replaceAll(NMD_SENTENCE_BREAK, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function parseInlineContent(raw: string): NmdInlineNode[] {
  const nodes: NmdInlineNode[] = [];
  const pattern = /\[[a-z][a-z0-9-]*(?:\s+[a-z0-9-]+)*(?::[^\]]+)?\]/giu;
  let cursor = 0;

  while (cursor < raw.length) {
    const sentenceBreakIndex = raw.indexOf(NMD_SENTENCE_BREAK, cursor);
    pattern.lastIndex = cursor;
    const directiveMatch = pattern.exec(raw);

    const nextDirectiveIndex = directiveMatch?.index ?? Number.POSITIVE_INFINITY;
    const nextSentenceBreakIndex = sentenceBreakIndex === -1 ? Number.POSITIVE_INFINITY : sentenceBreakIndex;
    const nextIndex = Math.min(nextDirectiveIndex, nextSentenceBreakIndex);

    if (!Number.isFinite(nextIndex)) {
      pushText(nodes, raw.slice(cursor));
      break;
    }

    if (nextIndex > cursor) {
      pushText(nodes, raw.slice(cursor, nextIndex));
    }

    if (nextIndex === nextSentenceBreakIndex) {
      nodes.push({ type: "sentence_break" });
      cursor = nextIndex + NMD_SENTENCE_BREAK.length;
      continue;
    }

    nodes.push(parseDirectiveNode(directiveMatch![0]));
    cursor = nextIndex + directiveMatch![0].length;
  }

  return nodes;
}

function parseFrontmatter(lines: string[]): { frontmatter: NmdFrontmatter; nextIndex: number } {
  if (lines[0]?.trim() !== "---") {
    throw new Error("NMD must start with frontmatter.");
  }

  const body: string[] = [];
  let index = 1;

  while (index < lines.length && lines[index]?.trim() !== "---") {
    body.push(lines[index] ?? "");
    index += 1;
  }

  if (lines[index]?.trim() !== "---") {
    throw new Error("NMD frontmatter is not terminated.");
  }

  const record: Record<string, string> = {};

  for (const line of body) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const separatorIndex = trimmed.indexOf(":");
    if (separatorIndex === -1) {
      throw new Error(`Invalid frontmatter line: ${line}`);
    }

    const key = trimmed.slice(0, separatorIndex).trim();
    const value = trimmed.slice(separatorIndex + 1).trim();
    record[key] = value;
  }

  for (const field of NMD_REQUIRED_FRONTMATTER_FIELDS) {
    if (!record[field]) {
      throw new Error(`Missing required frontmatter field: ${field}`);
    }
  }

  return {
    frontmatter: {
      title: requiredRecordValue(record, "title"),
      author: requiredRecordValue(record, "author"),
      ageRange: requiredRecordValue(record, "ageRange"),
      defaultVoice: requiredRecordValue(record, "defaultVoice"),
      defaultPace: parseNumber(requiredRecordValue(record, "defaultPace"), "defaultPace"),
      defaultMood: parseMood(requiredRecordValue(record, "defaultMood"), "defaultMood"),
      ...(record.defaultSoundscape ? { defaultSoundscape: record.defaultSoundscape } : {})
    },
    nextIndex: index + 1
  };
}

function parseChapters(lines: string[]): NmdChapter[] {
  const chapters: NmdChapter[] = [];
  let index = 0;

  while (index < lines.length) {
    while (index < lines.length && !lines[index]?.trim()) {
      index += 1;
    }

    if (index >= lines.length) break;

    const headingLine = lines[index] ?? "";
    if (!headingLine.startsWith("# ")) {
      throw new Error(`Expected chapter heading, found: ${headingLine}`);
    }

    const heading = headingLine.slice(2).trim();
    index += 1;

    let metadata: NmdChapterMetadata = {};
    while (index < lines.length && !lines[index]?.trim()) {
      index += 1;
    }

    if (index < lines.length && isMetadataLine(lines[index] ?? "")) {
      metadata = parseChapterMetadataLine(lines[index] ?? "");
      index += 1;
    }

    const blockLines: string[] = [];
    while (index < lines.length) {
      const current = lines[index] ?? "";
      if (current.startsWith("# ")) break;
      blockLines.push(current);
      index += 1;
    }

    const blocks = parseParagraphBlocks(blockLines);
    chapters.push({ heading, metadata, blocks });
  }

  return chapters;
}

function parseParagraphBlocks(lines: string[]): NmdParagraphBlock[] {
  const blocks: NmdParagraphBlock[] = [];
  let buffer: string[] = [];

  const flush = () => {
    const raw = buffer.join("\n").trim();
    buffer = [];
    if (!raw) return;

    blocks.push({
      type: "paragraph",
      raw,
      children: parseInlineContent(raw)
    });
  };

  for (const line of lines) {
    if (!line.trim()) {
      flush();
      continue;
    }

    buffer.push(line);
  }

  flush();

  return blocks;
}

function parseChapterMetadataLine(line: string): NmdChapterMetadata {
  const inner = line.trim().slice(1, -1).trim();
  if (!inner) return {};

  const metadata: NmdChapterMetadata = {};

  for (const entry of splitMetadataEntries(inner)) {
    const separatorIndex = entry.indexOf(":");
    if (separatorIndex === -1) {
      throw new Error(`Invalid chapter metadata entry: ${entry}`);
    }

    const key = entry.slice(0, separatorIndex).trim();
    const value = entry.slice(separatorIndex + 1).trim();

    if (key === "pace") {
      metadata.pace = parseNumber(value, "pace");
    } else if (key === "mood") {
      metadata.mood = parseMood(value, "mood");
    } else if (key === "ambient") {
      metadata.ambient = value;
    } else if (key === "voice") {
      metadata.voice = value;
    }
  }

  return metadata;
}

function parseDirectiveNode(raw: string): NmdDirectiveNode {
  const inner = raw.slice(1, -1).trim();
  const separatorIndex = inner.indexOf(":");
  const name = (separatorIndex === -1 ? inner : inner.slice(0, separatorIndex)).trim().toLowerCase().replace(/\s+/gu, " ");
  const value = separatorIndex === -1 ? undefined : inner.slice(separatorIndex + 1).trim();
  const kind = classifyDirective(name, value);

  if (!isValidDirectiveName(name) && kind === "unknown") {
    return {
      type: "directive",
      raw,
      name,
      kind: "unknown",
      value
    };
  }

  return {
    type: "directive",
    raw,
    name,
    kind,
    value
  };
}

function normalizeSource(source: string): string {
  return source.replace(/\r\n/g, "\n").trim();
}

function splitMetadataEntries(value: string): string[] {
  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function parseNumber(value: string, label: string): number {
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Invalid numeric value for ${label}: ${value}`);
  }

  return parsed;
}

function isMetadataLine(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.startsWith("{") && trimmed.endsWith("}");
}

function pushText(nodes: NmdInlineNode[], value: string) {
  if (!value) return;

  const previous = nodes.at(-1);
  if (previous?.type === "text") {
    previous.value += value;
    return;
  }

  nodes.push({
    type: "text",
    value
  });
}

function requiredRecordValue(record: Record<string, string>, key: string): string {
  const value = record[key];
  if (!value) {
    throw new Error(`Missing required frontmatter field: ${key}`);
  }

  return value;
}

function parseMood(value: string, label: string): NmdMood {
  if (!isNmdMood(value)) {
    throw new Error(`Invalid mood value for ${label}: ${value}`);
  }

  return value;
}
