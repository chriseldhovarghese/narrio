import { describe, expect, it } from "vitest";
import { extractPdfText, type PdfTextParser } from "./pdf.js";
import type { OcrClient, OcrPageInput } from "./ocr.js";
import type { PdfPageRenderer } from "./pdfPageRenderer.js";

describe("extractPdfText", () => {
  it("uses text extraction when the parsed PDF has enough text", async () => {
    const parser = fakeParser([
      { pageNumber: 1, text: "A".repeat(100) },
      { pageNumber: 2, text: "B".repeat(100) }
    ]);

    const result = await extractPdfText(new Uint8Array([1, 2, 3]), { parser });

    expect(result.mode).toBe("text");
    expect(result.text).toContain("A".repeat(100));
  });

  it("falls back to OCR when text extraction is sparse", async () => {
    const parser = fakeParser([{ pageNumber: 1, text: "1" }]);
    const ocrPages: OcrPageInput[] = [{ pageNumber: 1, content: new Uint8Array([1]), mimeType: "image/png" }];
    const ocrClient: OcrClient = {
      async detectDocumentText() {
        return "OCR produced a real paragraph.";
      }
    };

    const result = await extractPdfText(new Uint8Array([1]), {
      parser,
      ocrClient,
      ocrPages
    });

    expect(result.mode).toBe("ocr");
    expect(result.text).toBe("OCR produced a real paragraph.");
    expect(result.warnings).toEqual(["Text extraction produced sparse output; OCR fallback was used."]);
  });

  it("renders pages on demand when only a page renderer is configured", async () => {
    const parser = fakeParser([{ pageNumber: 1, text: "." }]);
    const rendered: OcrPageInput[] = [
      { pageNumber: 1, content: new Uint8Array([9, 9, 9]), mimeType: "image/png" }
    ];
    const pageRenderer: PdfPageRenderer = {
      async renderPages() {
        return rendered;
      }
    };
    let seenContent: Uint8Array | null = null;
    const ocrClient: OcrClient = {
      async detectDocumentText(page) {
        seenContent = page.content;
        return "Rendered OCR text.";
      }
    };

    const result = await extractPdfText(new Uint8Array([1]), {
      parser,
      ocrClient,
      pageRenderer
    });

    expect(result.mode).toBe("ocr");
    expect(result.text).toBe("Rendered OCR text.");
    expect(seenContent).toEqual(new Uint8Array([9, 9, 9]));
  });

  it("throws when text is sparse and neither OCR pages nor a renderer were provided", async () => {
    const parser = fakeParser([{ pageNumber: 1, text: "" }]);
    await expect(extractPdfText(new Uint8Array([1]), { parser })).rejects.toThrow(/no OCR page images or renderer/u);
  });
});

function fakeParser(pages: { pageNumber: number; text: string }[]): PdfTextParser {
  return {
    async parse() {
      return {
        pages,
        metadata: {
          title: "Fixture"
        }
      };
    }
  };
}
