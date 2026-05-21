import { normalizeExtractedPages, type ExtractedPageText, type NormalizeExtractionResult } from "./normalize.js";
import { createUnavailableOcrClient, ocrPdfPages, type OcrClient, type OcrPageInput } from "./ocr.js";
import type { PdfPageRenderer, PdfPageRenderOptions } from "./pdfPageRenderer.js";

export interface PdfTextParseResult {
  pages: ExtractedPageText[];
  metadata?: {
    title?: string;
    author?: string;
    pageCount?: number;
  };
}

export interface PdfTextParser {
  parse(input: Uint8Array): Promise<PdfTextParseResult>;
}

export interface ExtractPdfTextOptions {
  parser: PdfTextParser;
  ocrClient?: OcrClient;
  ocrPages?: OcrPageInput[];
  pageRenderer?: PdfPageRenderer;
  pageRenderOptions?: PdfPageRenderOptions;
  minTextCharactersPerPage?: number;
}

export interface PdfExtractionResult extends NormalizeExtractionResult {
  mode: "text" | "ocr";
  metadata: PdfTextParseResult["metadata"];
  warnings: string[];
}

export async function extractPdfText(
  input: Uint8Array,
  options: ExtractPdfTextOptions
): Promise<PdfExtractionResult> {
  const parsed = await options.parser.parse(input);
  const warnings: string[] = [];
  const minTextCharactersPerPage = options.minTextCharactersPerPage ?? 80;

  if (hasEnoughText(parsed.pages, minTextCharactersPerPage)) {
    return {
      ...normalizeExtractedPages(parsed.pages),
      mode: "text",
      metadata: parsed.metadata,
      warnings
    };
  }

  warnings.push("Text extraction produced sparse output; OCR fallback was used.");
  const ocrPages = await resolveOcrPages(input, options);
  if (ocrPages.length === 0) {
    throw new Error("PDF text extraction was sparse and no OCR page images or renderer were provided.");
  }

  const ocrClient = options.ocrClient ?? createUnavailableOcrClient();
  const ocrResult = await ocrPdfPages({
    client: ocrClient,
    pages: ocrPages
  });

  return {
    ...normalizeExtractedPages(ocrResult),
    mode: "ocr",
    metadata: parsed.metadata,
    warnings
  };
}

async function resolveOcrPages(input: Uint8Array, options: ExtractPdfTextOptions): Promise<OcrPageInput[]> {
  if (options.ocrPages && options.ocrPages.length > 0) {
    return options.ocrPages;
  }

  if (options.pageRenderer) {
    return options.pageRenderer.renderPages(input, options.pageRenderOptions);
  }

  return [];
}

function hasEnoughText(pages: ExtractedPageText[], minTextCharactersPerPage: number): boolean {
  if (pages.length === 0) return false;

  const pagesWithText = pages.filter((page) => countLettersAndNumbers(page.text) >= minTextCharactersPerPage);
  return pagesWithText.length / pages.length >= 0.7;
}

function countLettersAndNumbers(value: string): number {
  return [...value].filter((char) => /[\p{L}\p{N}]/u.test(char)).length;
}
