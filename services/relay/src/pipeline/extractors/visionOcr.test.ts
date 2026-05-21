import { describe, expect, it } from "vitest";
import { createGoogleVisionOcrClient } from "./visionOcr.js";

describe("createGoogleVisionOcrClient", () => {
  it("reads full document text from an injected Vision client", async () => {
    const client = createGoogleVisionOcrClient({
      client: {
        async documentTextDetection(request) {
          expect(Buffer.isBuffer(request.image.content)).toBe(true);
          return [
            {
              fullTextAnnotation: {
                text: "The scanned page text."
              }
            }
          ];
        }
      }
    });

    await expect(client.detectDocumentText({
      pageNumber: 1,
      content: new Uint8Array([1, 2, 3]),
      mimeType: "image/png"
    })).resolves.toBe("The scanned page text.");
  });
});
