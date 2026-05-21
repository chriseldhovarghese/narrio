export interface ExtractedPageText {
  pageNumber: number;
  text: string;
}

export interface NormalizeExtractionResult {
  text: string;
  pages: ExtractedPageText[];
  removedRepeatedLines: string[];
}

export interface NormalizeExtractionOptions {
  repeatedLineThreshold?: number;
  maxRepeatedLineLength?: number;
}

export function normalizeExtractedPages(
  pages: ExtractedPageText[],
  options: NormalizeExtractionOptions = {}
): NormalizeExtractionResult {
  const repeatedLines = findRepeatedPageLines(pages, options);
  const repeatedSet = new Set(repeatedLines);

  const normalizedPages = pages.map((page) => ({
    pageNumber: page.pageNumber,
    text: normalizePageText(removeRepeatedLines(page.text, repeatedSet))
  }));

  return {
    pages: normalizedPages,
    text: normalizedPages
      .map((page) => page.text)
      .filter(Boolean)
      .join("\n\n")
      .trim(),
    removedRepeatedLines: repeatedLines
  };
}

export function normalizePageText(input: string): string {
  return input
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/([A-Za-z])-\n([a-z])/g, "$1$2")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function findRepeatedPageLines(
  pages: ExtractedPageText[],
  options: NormalizeExtractionOptions
): string[] {
  const threshold = options.repeatedLineThreshold ?? Math.max(2, Math.ceil(pages.length * 0.6));
  const maxLength = options.maxRepeatedLineLength ?? 80;
  const counts = new Map<string, number>();

  for (const page of pages) {
    const edgeLines = getPageEdgeLines(page.text)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && line.length <= maxLength);
    const seenOnPage = new Set(edgeLines);

    for (const line of seenOnPage) {
      counts.set(line, (counts.get(line) ?? 0) + 1);
    }
  }

  return [...counts.entries()]
    .filter(([, count]) => count >= threshold)
    .map(([line]) => line);
}

function getPageEdgeLines(text: string): string[] {
  const lines = text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  return [
    ...lines.slice(0, 2),
    ...lines.slice(Math.max(0, lines.length - 2))
  ];
}

function removeRepeatedLines(text: string, repeatedLines: Set<string>): string {
  return text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((line) => {
      const trimmed = line.trim();
      return !repeatedLines.has(trimmed) && !isLikelyPageNumber(trimmed);
    })
    .join("\n");
}

function isLikelyPageNumber(value: string): boolean {
  return /^\d{1,5}$/u.test(value);
}
