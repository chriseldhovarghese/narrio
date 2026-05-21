export interface ParsedChapter {
  idx: number;
  title: string | null;
  paragraphs: string[];
}

export async function parseEpub(): Promise<ParsedChapter[]> {
  throw new Error("EPUB parsing is not implemented yet.");
}
