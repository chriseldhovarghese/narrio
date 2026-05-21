import { describe, expect, it } from "vitest";
import { createPdfParseTextParser } from "./pdfParse.js";

describe("createPdfParseTextParser", () => {
  it("collects text per rendered page and maps metadata", async () => {
    const parser = createPdfParseTextParser({
      async importModule() {
        return async (_input: Buffer, options?: { pagerender?: (pageData: FakePageData) => Promise<string> }) => {
          await options?.pagerender?.(fakePage("Ember woke."));
          await options?.pagerender?.(fakePage("The moon glowed."));

          return {
            numpages: 2,
            info: {
              Title: "Moon Cave",
              Author: "Narrio Fixture"
            }
          };
        };
      }
    });

    const result = await parser.parse(new Uint8Array([1, 2, 3]));

    expect(result).toEqual({
      pages: [
        { pageNumber: 1, text: "Ember woke." },
        { pageNumber: 2, text: "The moon glowed." }
      ],
      metadata: {
        title: "Moon Cave",
        author: "Narrio Fixture",
        pageCount: 2
      }
    });
  });

  it("falls back to form-feed page splitting when pagerender is not used", async () => {
    const parser = createPdfParseTextParser({
      async importModule() {
        return {
          default: async () => ({
            text: "Page one.\fPage two."
          })
        };
      }
    });

    await expect(parser.parse(new Uint8Array([1]))).resolves.toMatchObject({
      pages: [
        { pageNumber: 1, text: "Page one." },
        { pageNumber: 2, text: "Page two." }
      ]
    });
  });
});

interface FakePageData {
  getTextContent(): Promise<{ items: Array<{ str?: string }> }>;
}

function fakePage(text: string): FakePageData {
  return {
    async getTextContent() {
      return {
        items: text.split(" ").map((str) => ({ str }))
      };
    }
  };
}
