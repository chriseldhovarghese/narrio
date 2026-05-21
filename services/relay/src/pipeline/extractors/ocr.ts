import type { ExtractedPageText } from "./normalize.js";

export interface OcrPageInput {
  pageNumber: number;
  content: Uint8Array;
  mimeType: string;
}

export interface OcrClient {
  detectDocumentText(page: OcrPageInput): Promise<string>;
}

export interface OcrPdfPagesOptions {
  client: OcrClient;
  pages: OcrPageInput[];
  batchSize?: number;
}

export async function ocrPdfPages(options: OcrPdfPagesOptions): Promise<ExtractedPageText[]> {
  const batchSize = Math.max(1, options.batchSize ?? 4);
  const results: ExtractedPageText[] = [];

  for (let index = 0; index < options.pages.length; index += batchSize) {
    const batch = options.pages.slice(index, index + batchSize);
    const pageResults = await Promise.all(
      batch.map(async (page) => ({
        pageNumber: page.pageNumber,
        text: await options.client.detectDocumentText(page)
      }))
    );
    results.push(...pageResults);
  }

  return results.sort((left, right) => left.pageNumber - right.pageNumber);
}

export function createUnavailableOcrClient(): OcrClient {
  return {
    async detectDocumentText() {
      throw new Error("OCR client is not configured. Attach a Google Cloud Vision adapter before processing scanned PDFs.");
    }
  };
}
