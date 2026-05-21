import { describe, expect, it } from "vitest";
import { normalizeExtractedPages, normalizePageText } from "./normalize.js";

describe("normalizePageText", () => {
  it("normalizes line endings, spaces, and hyphenated line breaks", () => {
    expect(normalizePageText("The little drag-\r\non   slept.\n\n\nA  bell rang.")).toBe("The little dragon slept.\n\nA bell rang.");
  });
});

describe("normalizeExtractedPages", () => {
  it("removes repeated page-edge lines", () => {
    const result = normalizeExtractedPages([
      { pageNumber: 1, text: "Narrio Sample\nOnce upon a time.\n1" },
      { pageNumber: 2, text: "Narrio Sample\nThe cave was quiet.\n2" },
      { pageNumber: 3, text: "Narrio Sample\nThe story ended.\n3" }
    ]);

    expect(result.text).toBe("Once upon a time.\n\nThe cave was quiet.\n\nThe story ended.");
    expect(result.removedRepeatedLines).toEqual(["Narrio Sample"]);
  });
});
