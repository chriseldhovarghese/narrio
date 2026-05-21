import type { ParsedChapter } from "./epub.js";

export function parseTxt(text: string): ParsedChapter[] {
  return [
    {
      idx: 0,
      title: null,
      paragraphs: text.split(/\n{2,}/).map((paragraph) => paragraph.trim()).filter(Boolean)
    }
  ];
}
