import type { OcrClient } from "./ocr.js";

interface VisionDetectionResult {
  fullTextAnnotation?: {
    text?: string;
  };
  textAnnotations?: Array<{
    description?: string;
  }>;
}

interface VisionImageAnnotatorClient {
  documentTextDetection(request: {
    image: {
      content: Buffer;
    };
  }): Promise<[VisionDetectionResult]>;
}

interface VisionModule {
  ImageAnnotatorClient?: new () => VisionImageAnnotatorClient;
}

export interface GoogleVisionOcrClientOptions {
  importModule?: () => Promise<unknown>;
  client?: VisionImageAnnotatorClient;
}

export function createGoogleVisionOcrClient(options: GoogleVisionOcrClientOptions = {}): OcrClient {
  return {
    async detectDocumentText(page) {
      const client = options.client ?? await createVisionClient(options.importModule);
      const [result] = await client.documentTextDetection({
        image: {
          content: Buffer.from(page.content)
        }
      });

      return result.fullTextAnnotation?.text ?? result.textAnnotations?.[0]?.description ?? "";
    }
  };
}

async function createVisionClient(importModule?: () => Promise<unknown>): Promise<VisionImageAnnotatorClient> {
  const loaded = importModule ? await importModule() : await dynamicImport("@google-cloud/vision");
  const constructor = (loaded as VisionModule).ImageAnnotatorClient;

  if (!constructor) {
    throw new Error("@google-cloud/vision did not expose ImageAnnotatorClient.");
  }

  return new constructor();
}

async function dynamicImport(specifier: string): Promise<unknown> {
  const importer = new Function("specifier", "return import(specifier)") as (value: string) => Promise<unknown>;
  return importer(specifier);
}
