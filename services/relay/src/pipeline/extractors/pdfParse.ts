import type { ExtractedPageText } from "./normalize.js";
import type { PdfTextParseResult, PdfTextParser } from "./pdf.js";

interface PdfParseOutput {
  text?: string;
  numpages?: number;
  info?: {
    Title?: string;
    Author?: string;
  };
  metadata?: {
    get?: (key: string) => unknown;
  };
}

interface PdfPageData {
  getTextContent(): Promise<{
    items: Array<{
      str?: string;
      transform?: unknown;
    }>;
  }>;
}

type PdfParseFunction = (
  input: Buffer,
  options?: {
    pagerender?: (pageData: PdfPageData) => Promise<string>;
  }
) => Promise<PdfParseOutput>;

interface PdfParseModule {
  default?: PdfParseFunction;
}

export interface PdfParseTextParserOptions {
  importModule?: () => Promise<unknown>;
}

export function createPdfParseTextParser(options: PdfParseTextParserOptions = {}): PdfTextParser {
  return {
    async parse(input) {
      const pdfParse = await loadPdfParse(options.importModule);
      const pages: ExtractedPageText[] = [];
      let pageNumber = 0;

      const parsed = await pdfParse(Buffer.from(input), {
        async pagerender(pageData) {
          pageNumber += 1;
          const text = await renderPageText(pageData);
          pages.push({
            pageNumber,
            text
          });
          return text;
        }
      });

      const parsedPages = pages.length > 0 ? pages : splitParsedTextIntoPages(parsed.text ?? "");
      const metadata = extractMetadata(parsed);

      return {
        pages: parsedPages,
        ...(metadata ? { metadata } : {})
      } satisfies PdfTextParseResult;
    }
  };
}

async function loadPdfParse(importModule?: () => Promise<unknown>): Promise<PdfParseFunction> {
  const loaded = importModule ? await importModule() : await dynamicImport("pdf-parse");
  const candidate = typeof loaded === "function" ? loaded : (loaded as PdfParseModule).default;

  if (typeof candidate !== "function") {
    throw new Error("pdf-parse did not expose a callable parser.");
  }

  return candidate as PdfParseFunction;
}

async function renderPageText(pageData: PdfPageData): Promise<string> {
  const content = await pageData.getTextContent();
  return content.items
    .map((item) => item.str ?? "")
    .join(" ")
    .replace(/[ \t]+/g, " ")
    .trim();
}

function splitParsedTextIntoPages(text: string): ExtractedPageText[] {
  const pages = text.split(/\f/u);
  return pages.map((pageText, index) => ({
    pageNumber: index + 1,
    text: pageText
  }));
}

function extractTitle(parsed: PdfParseOutput): string | undefined {
  return stringValue(parsed.info?.Title) ?? stringValue(parsed.metadata?.get?.("dc:title"));
}

function extractAuthor(parsed: PdfParseOutput): string | undefined {
  return stringValue(parsed.info?.Author) ?? stringValue(parsed.metadata?.get?.("dc:creator"));
}

function extractMetadata(parsed: PdfParseOutput): PdfTextParseResult["metadata"] | undefined {
  const metadata: NonNullable<PdfTextParseResult["metadata"]> = {};
  const title = extractTitle(parsed);
  const author = extractAuthor(parsed);

  if (title) metadata.title = title;
  if (author) metadata.author = author;
  if (parsed.numpages !== undefined) metadata.pageCount = parsed.numpages;

  return Object.keys(metadata).length > 0 ? metadata : undefined;
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

async function dynamicImport(specifier: string): Promise<unknown> {
  const importer = new Function("specifier", "return import(specifier)") as (value: string) => Promise<unknown>;
  return importer(specifier);
}
