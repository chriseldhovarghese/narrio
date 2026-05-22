import { describe, expect, it } from "vitest";
import {
  MAX_MODULE_NMD_CHARACTERS,
  modularizeNmd,
  parseModularizerResponse,
  validateModuleSlices
} from "./modularizer.js";
import type { GenerateTextRequest, GenerateTextResponse, PipelineLlmClient } from "../llm/vertex.js";

function fakeLlm(response: string | Error): PipelineLlmClient {
  return {
    async generateText(_request: GenerateTextRequest): Promise<GenerateTextResponse> {
      if (response instanceof Error) throw response;
      return { text: response, model: "gemini-pro" };
    }
  };
}

const SAMPLE_NMD = `---
title: The Lantern Map
author: Narrio Test
ageRange: 5-7
defaultVoice: narrator-warm
defaultPace: 1.0
defaultMood: cozy
---

# Chapter 1: The Attic Lantern

[character:Mira]Mira found a brass lantern under a folded quilt. The glass glowed whenever she whispered a question.

She asked where lost things went, and a tiny map shimmered across the wall.

# Chapter 2: Across The Rooftops
{mood: dramatic}

[character:Mira]Mira climbed to the rooftop with her brother Sol. Chimneys pointed like signposts toward the old clock tower.

[character:Sol]Sol laughed when the lantern beam became a bridge of gold. Together they stepped into the wind.`;

function expectContiguousCoverage(modules: Array<{ startNmdIndex: number; endNmdIndex: number; bodyNmd: string }>, nmd: string) {
  expect(modules[0]?.startNmdIndex).toBe(0);
  let cursor = 0;
  for (const module of modules) {
    expect(module.startNmdIndex).toBe(cursor);
    expect(module.endNmdIndex).toBeGreaterThan(module.startNmdIndex);
    expect(module.bodyNmd).toBe(nmd.slice(module.startNmdIndex, module.endNmdIndex));
    cursor = module.endNmdIndex;
  }
  expect(cursor).toBe(nmd.length);
}

describe("parseModularizerResponse", () => {
  it("parses fenced JSON module output", () => {
    const parsed = parseModularizerResponse(`\`\`\`json
{"modules":[{"name":"The Lantern","summary":"Mira finds a lantern.","mood":"cozy","characters":["Mira"],"startNmdIndex":0,"endNmdIndex":10}]}
\`\`\``);

    expect(parsed).toEqual([
      {
        name: "The Lantern",
        summary: "Mira finds a lantern.",
        mood: "cozy",
        characters: ["Mira"],
        startNmdIndex: 0,
        endNmdIndex: 10
      }
    ]);
  });

  it("rejects malformed module output", () => {
    expect(parseModularizerResponse('{"modules":[{"name":"Missing range"}]}')).toBeNull();
  });
});

describe("validateModuleSlices", () => {
  it("requires exact range coverage with no gaps", () => {
    expect(
      validateModuleSlices(
        [
          {
            name: "Opening",
            summary: "Start",
            mood: "cozy",
            characters: [],
            startNmdIndex: 0,
            endNmdIndex: 3
          },
          {
            name: "Ending",
            summary: "End",
            mood: "cozy",
            characters: [],
            startNmdIndex: 4,
            endNmdIndex: SAMPLE_NMD.length
          }
        ],
        SAMPLE_NMD
      )
    ).toBeNull();
  });

  it("rejects oversized LLM ranges before TTS rendering", () => {
    const largeNmd = buildLargeNmd(1_200);
    expect(
      validateModuleSlices(
        [
          {
            name: "Everything",
            summary: "A single oversized module.",
            mood: "cozy",
            characters: [],
            startNmdIndex: 0,
            endNmdIndex: largeNmd.length
          }
        ],
        largeNmd
      )
    ).toBeNull();
  });
});

describe("modularizeNmd", () => {
  it("uses deterministic LLM JSON when ranges cover the full NMD", async () => {
    const secondStart = SAMPLE_NMD.indexOf("# Chapter 2");
    const llm = fakeLlm(
      JSON.stringify({
        modules: [
          {
            name: "The Attic Lantern",
            summary: "Mira discovers a lantern and its hidden map.",
            mood: "cozy",
            characters: ["Mira"],
            startNmdIndex: 0,
            endNmdIndex: secondStart
          },
          {
            name: "Across The Rooftops",
            summary: "Mira and Sol follow the lantern toward the clock tower.",
            mood: "dramatic",
            characters: ["Mira", "Sol"],
            startNmdIndex: secondStart,
            endNmdIndex: SAMPLE_NMD.length
          }
        ]
      })
    );

    const modules = await modularizeNmd({ nmd: SAMPLE_NMD, storyId: "story_1" }, { llm });

    expect(modules).toHaveLength(2);
    expect(modules.map((module) => module.name)).toEqual(["The Attic Lantern", "Across The Rooftops"]);
    expect(modules[1]?.mood).toBe("dramatic");
    expect(modules[1]?.characters).toEqual(["Mira", "Sol"]);
    expectContiguousCoverage(modules, SAMPLE_NMD);
  });

  it("falls back to deterministic splitting when LLM ranges are invalid", async () => {
    const llm = fakeLlm(
      JSON.stringify({
        modules: [
          {
            name: "Chapter 1 Part 1",
            summary: "Bad range.",
            mood: "cozy",
            characters: [],
            startNmdIndex: 2,
            endNmdIndex: SAMPLE_NMD.length
          }
        ]
      })
    );

    const modules = await modularizeNmd({ nmd: SAMPLE_NMD, storyId: "story_1" }, { llm });

    expect(modules.length).toBeGreaterThanOrEqual(1);
    expect(modules[0]?.name).not.toMatch(/chapter\s+\d+\s+part/iu);
    expectContiguousCoverage(modules, SAMPLE_NMD);
  });

  it("falls back when the LLM is unavailable", async () => {
    const modules = await modularizeNmd(
      { nmd: SAMPLE_NMD, storyId: "story_1" },
      { llm: fakeLlm(new Error("Vertex unavailable")) }
    );

    expect(modules.length).toBeGreaterThanOrEqual(1);
    expect(modules[0]?.summary).toContain("Mira");
    expectContiguousCoverage(modules, SAMPLE_NMD);
  });

  it("splits a large NMD into contiguous TTS-sized modules with unique non-generic names", async () => {
    const largeNmd = buildLargeNmd(10_000);

    const modules = await modularizeNmd(
      { nmd: largeNmd, storyId: "story_large" },
      { llm: fakeLlm(new Error("offline")) }
    );

    expect(modules.length).toBeGreaterThanOrEqual(12);
    expect(new Set(modules.map((module) => module.name)).size).toBe(modules.length);
    for (const module of modules) {
      expect(module.name).not.toMatch(/^chapter\s+\d+(?:\s+part\s+\d+)?$/iu);
      expect(module.bodyNmd.length).toBeLessThanOrEqual(MAX_MODULE_NMD_CHARACTERS);
    }
    expectContiguousCoverage(modules, largeNmd);
  });

  it("falls back when the LLM returns one module that would exceed TTS limits", async () => {
    const largeNmd = buildLargeNmd(2_000);
    const llm = fakeLlm(
      JSON.stringify({
        modules: [
          {
            name: "The Whole Story",
            summary: "Badly undersliced output.",
            mood: "cozy",
            characters: [],
            startNmdIndex: 0,
            endNmdIndex: largeNmd.length
          }
        ]
      })
    );

    const modules = await modularizeNmd({ nmd: largeNmd, storyId: "story_large" }, { llm });

    expect(modules.length).toBeGreaterThan(1);
    for (const module of modules) {
      expect(module.bodyNmd.length).toBeLessThanOrEqual(MAX_MODULE_NMD_CHARACTERS);
    }
    expectContiguousCoverage(modules, largeNmd);
  });
});

function buildLargeNmd(wordCount: number): string {
  const words = Array.from({ length: wordCount }, (_, index) => `word${index}`);
  const paragraphs: string[] = [];
  for (let index = 0; index < words.length; index += 120) {
    paragraphs.push(`${words.slice(index, index + 120).join(" ")}.`);
  }

  const chapters = [0, 12, 24, 36, 48, 60, 72]
    .map((paragraphIndex, chapterIndex) => {
      const body = paragraphs.slice(paragraphIndex, paragraphIndex + 12).join("\n\n");
      return `# Chapter ${chapterIndex + 1}: Lantern Path ${chapterIndex + 1}\n\n${body}`;
    })
    .join("\n\n");

  return `---
title: The Long Lantern Path
author: Narrio Test
ageRange: 7-9
defaultVoice: narrator-warm
defaultPace: 1.0
defaultMood: cozy
---

${chapters}`;
}
