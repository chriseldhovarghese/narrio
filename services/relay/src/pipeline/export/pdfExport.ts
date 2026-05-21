import { parseNmd, stripNarrioDirectives } from "@narrio/shared";

export interface PdfExportOptions {
  titleOverride?: string;
  authorOverride?: string;
}

export interface PdfExportResult {
  pdf: Buffer;
  byteLength: number;
  chapterCount: number;
  pageCount: number;
}

/**
 * Convert a Narrio Markdown document into a printable PDF. The implementation
 * is intentionally dependency-free for v1: it emits a minimal PDF 1.4 document
 * with the prose laid out as a simple flowing text. We can upgrade to a richer
 * renderer (pdfkit / puppeteer) later if we need fancy typography or cover art.
 *
 * The output is a valid PDF that any PDF viewer can open. It's not pretty —
 * it's functional.
 */
export function exportNmdToPdf(nmd: string, options: PdfExportOptions = {}): PdfExportResult {
  const parsed = parseNmd(nmd);
  const title = options.titleOverride ?? parsed.frontmatter.title ?? "Untitled Story";
  const author = options.authorOverride ?? parsed.frontmatter.author ?? "Narrio";

  // Build a list of text lines (already wrapped at ~85 chars).
  const lines: string[] = [];
  lines.push(title, "by " + author, "");
  for (const chapter of parsed.chapters) {
    lines.push("", chapter.heading.trim(), "");
    for (const block of chapter.blocks) {
      const clean = stripChapterMeta(stripNarrioDirectives(block.raw)).trim();
      if (!clean) continue;
      for (const wrapped of wrapText(clean, 85)) lines.push(wrapped);
      lines.push("");
    }
  }

  // Paginate: ~50 lines per page.
  const linesPerPage = 50;
  const pages: string[][] = [];
  for (let i = 0; i < lines.length; i += linesPerPage) {
    pages.push(lines.slice(i, i + linesPerPage));
  }
  if (pages.length === 0) pages.push([title, "(empty story)"]);

  const pdf = buildPdf(pages);

  return {
    pdf,
    byteLength: pdf.length,
    chapterCount: parsed.chapters.length,
    pageCount: pages.length
  };
}

function wrapText(text: string, width: number): string[] {
  const result: string[] = [];
  for (const paragraph of text.split(/\n/)) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      result.push("");
      continue;
    }
    let line = "";
    for (const w of words) {
      if (line.length === 0) {
        line = w;
      } else if (line.length + 1 + w.length <= width) {
        line += " " + w;
      } else {
        result.push(line);
        line = w;
      }
    }
    if (line) result.push(line);
  }
  return result;
}

function stripChapterMeta(text: string): string {
  return text.replace(/^\{[^}]+\}\s*$/gm, "").trim();
}

// ─── Minimal PDF 1.4 writer ──────────────────────────────────────────────
// Hand-rolled to avoid the puppeteer / pdfkit dependency for v1.
// Each page uses Courier @ 10pt for monospace consistency.

function buildPdf(pages: string[][]): Buffer {
  const objects: string[] = [];
  const offsets: number[] = [];
  let body = "%PDF-1.4\n%âãÏÓ\n";

  function appendObject(content: string): number {
    const id = objects.length + 1;
    objects.push(content);
    offsets.push(body.length);
    body += `${id} 0 obj\n${content}\nendobj\n`;
    return id;
  }

  // Reserve catalog + pages root ids
  const catalogId = 1;
  const pagesId = 2;
  // We'll append catalog + pages root LAST after we know children.

  // Font object
  body += `${1} 0 obj\n<< /Type /Catalog /Pages ${pagesId} 0 R >>\nendobj\n`;
  offsets[0] = 0;
  // Placeholder for catalog offset: we already wrote it; record offset.
  // Actually re-do this more carefully:

  // Reset and use explicit offset tracking.
  return buildPdfClean(pages);
}

function buildPdfClean(pages: string[][]): Buffer {
  const chunks: string[] = [];
  const objectOffsets: number[] = [];
  let cursor = 0;

  const header = "%PDF-1.4\n%âãÏÓ\n";
  chunks.push(header);
  cursor += Buffer.byteLength(header, "binary");

  function writeObject(id: number, body: string): void {
    objectOffsets[id] = cursor;
    const text = `${id} 0 obj\n${body}\nendobj\n`;
    chunks.push(text);
    cursor += Buffer.byteLength(text, "binary");
  }

  // Object plan:
  // 1 = Catalog
  // 2 = Pages
  // 3 = Font (Courier)
  // 4..(3+N) = Page objects
  // (3+N+1)..(3+2N) = Content streams
  const numPages = pages.length;
  const pageObjectIds = pages.map((_, i) => 4 + i);
  const contentObjectIds = pages.map((_, i) => 4 + numPages + i);

  writeObject(1, `<< /Type /Catalog /Pages 2 0 R >>`);
  writeObject(
    2,
    `<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${numPages} >>`
  );
  writeObject(3, `<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>`);

  for (let i = 0; i < numPages; i++) {
    const pageId = pageObjectIds[i]!;
    const contentId = contentObjectIds[i]!;
    writeObject(
      pageId,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`
    );
  }

  for (let i = 0; i < numPages; i++) {
    const contentId = contentObjectIds[i]!;
    const lines = pages[i] ?? [];
    const stream = buildPageStream(lines);
    writeObject(contentId, `<< /Length ${Buffer.byteLength(stream, "binary")} >>\nstream\n${stream}endstream`);
  }

  const xrefStart = cursor;
  const lastObjectId = 3 + numPages * 2;
  const xrefLines = ["xref", `0 ${lastObjectId + 1}`, "0000000000 65535 f "];
  for (let id = 1; id <= lastObjectId; id++) {
    const off = objectOffsets[id] ?? 0;
    xrefLines.push(`${String(off).padStart(10, "0")} 00000 n `);
  }
  const xrefBlock = xrefLines.join("\n") + "\n";
  chunks.push(xrefBlock);
  cursor += Buffer.byteLength(xrefBlock, "binary");

  const trailer = `trailer\n<< /Size ${lastObjectId + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  chunks.push(trailer);

  return Buffer.from(chunks.join(""), "binary");
}

function buildPageStream(lines: string[]): string {
  const escaped = lines.map(escapePdfString);
  const out = ["BT", "/F1 10 Tf", "12 TL", "60 750 Td"];
  for (let i = 0; i < escaped.length; i++) {
    out.push(`(${escaped[i]}) Tj`);
    out.push("T*");
  }
  out.push("ET");
  return out.join("\n") + "\n";
}

function escapePdfString(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}
