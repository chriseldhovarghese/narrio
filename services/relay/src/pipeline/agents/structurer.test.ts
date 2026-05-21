import { describe, expect, it } from "vitest";
import { parseStructurerResponse, structure, type StructurerInput } from "./structurer.js";
import type { GenerateTextRequest, GenerateTextResponse, PipelineLlmClient } from "../llm/vertex.js";

function fakeLlm(responses: Array<GenerateTextResponse | string> | GenerateTextResponse): PipelineLlmClient {
  const queue = Array.isArray(responses) ? [...responses] : [responses];
  return {
    async generateText(_request: GenerateTextRequest): Promise<GenerateTextResponse> {
      const next = queue.shift();
      if (!next) throw new Error("LLM stub exhausted.");
      if (typeof next === "string") {
        return { text: next, model: "gemini-pro" };
      }
      return next;
    }
  };
}

const VALID_NMD = `---
title: The Curious Dragon
author: AI Studio (Narrio Generated)
ageRange: 5-9
defaultVoice: narrator-warm
defaultPace: 1.0
defaultMood: cozy
---

# Chapter 1: The Cave

Deep inside a quiet mountain, a small dragon named Ember opened her eyes.

# Chapter 2: The Storm

A great wind shook the mountain. Ember peered out of the cave.`;

const STRUCTURER_INPUT: StructurerInput = {
  rawNarrative: "A short children's story about a dragon named Ember waking up in a cave.",
  ageRange: "5-9",
  preferences: { title: "The Curious Dragon", defaultVoice: "narrator-warm", defaultPace: 1.0, mood: "cozy" }
};

describe("parseStructurerResponse", () => {
  it("returns null for non-JSON output", () => {
    expect(parseStructurerResponse("not json")).toBeNull();
  });

  it("returns null when nmd field is missing", () => {
    expect(parseStructurerResponse('{"warnings":[]}')).toBeNull();
  });

  it("parses fenced JSON output", () => {
    const raw = '```json\n{"nmd":"# X","warnings":["short"],"detectedCharacters":["A"]}\n```';
    const parsed = parseStructurerResponse(raw);
    expect(parsed?.nmd).toBe("# X");
    expect(parsed?.warnings).toEqual(["short"]);
    expect(parsed?.detectedCharacters).toEqual(["A"]);
  });
});

describe("structure", () => {
  it("returns parsed NMD plus metadata on a clean response", async () => {
    const llm = fakeLlm({
      text: JSON.stringify({
        nmd: VALID_NMD,
        warnings: [],
        detectedCharacters: ["Ember"]
      }),
      model: "gemini-pro"
    });

    const result = await structure(STRUCTURER_INPUT, { llm });

    expect(result.metadata.chapterCount).toBe(2);
    expect(result.metadata.wordCount).toBeGreaterThan(10);
    expect(result.metadata.detectedCharacters).toEqual(["Ember"]);
    expect(result.warnings).toEqual([]);
    expect(result.nmd).toContain("# Chapter 1: The Cave");
  });

  it("retries when the first response is not valid JSON", async () => {
    const llm = fakeLlm([
      "not json at all",
      JSON.stringify({ nmd: VALID_NMD, warnings: [], detectedCharacters: ["Ember"] })
    ]);

    const result = await structure(STRUCTURER_INPUT, { llm });
    expect(result.metadata.chapterCount).toBe(2);
  });

  it("retries when the first NMD is not parseable", async () => {
    const llm = fakeLlm([
      JSON.stringify({ nmd: "garbage without frontmatter", warnings: [], detectedCharacters: [] }),
      JSON.stringify({ nmd: VALID_NMD, warnings: [], detectedCharacters: [] })
    ]);

    const result = await structure(STRUCTURER_INPUT, { llm });
    expect(result.metadata.chapterCount).toBe(2);
  });

  it("throws after exhausting attempts on invalid output", async () => {
    const llm = fakeLlm(["not json", "still not json"]);
    await expect(structure(STRUCTURER_INPUT, { llm })).rejects.toThrow(/Structurer failed/u);
  });
});
