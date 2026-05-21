import { describe, expect, it } from "vitest";
import type { GenerateTextRequest, GenerateTextResponse, PipelineLlmClient } from "../llm/vertex.js";
import {
  buildEnricherPrompt,
  enrich,
  parseEnricherResponse,
  validateEnrichedNmd,
  type EnricherInput
} from "./enricher.js";

const baseInput: EnricherInput = {
  chunkText: "Ember peered out of the cave. The wind whispered back.",
  chapterContext: {
    mood: "cozy",
    pace: 1,
    ambient: "hearth"
  },
  previousChunkTail: "Ember had been asleep a moment before.",
  characters: [
    {
      name: "Ember",
      voiceHint: "small dragon, curious",
      description: "A small dragon who notices quiet details."
    }
  ],
  ageRange: "5-7"
};

describe("enrich", () => {
  it("returns valid enriched NMD from an injected LLM", async () => {
    const llm = fakeLlm([
      jsonResponse({
        enrichedNmd: "[emotion: curious]Ember peered out of the cave. The wind whispered back.",
        characterMentions: ["Ember"]
      })
    ]);

    const output = await enrich(baseInput, {
      llm,
      promptTemplate: promptTemplate()
    });

    expect(output).toEqual({
      enrichedNmd: "[emotion: curious]Ember peered out of the cave. The wind whispered back.",
      characterMentions: ["Ember"],
      expressionDensity: 0.5
    });
  });

  it("retries once when prose preservation fails", async () => {
    const llm = fakeLlm([
      jsonResponse({
        enrichedNmd: "[emotion: curious]Ember peered outside of the cave. The wind whispered back.",
        characterMentions: ["Ember"]
      }),
      jsonResponse({
        enrichedNmd: "[emotion: curious]Ember peered out of the cave. The wind whispered back.",
        characterMentions: ["Ember"]
      })
    ]);

    const output = await enrich(baseInput, {
      llm,
      promptTemplate: promptTemplate()
    });

    expect(output.enrichedNmd).toBe("[emotion: curious]Ember peered out of the cave. The wind whispered back.");
    expect(llm.requests).toHaveLength(2);
    expect(llm.requests[1]?.prompt).toContain("Prose preservation failed");
  });

  it("returns input unchanged after repeated invalid responses", async () => {
    const llm = fakeLlm([
      "not-json",
      jsonResponse({
        enrichedNmd: "Ember changed the sentence. The wind whispered back.",
        characterMentions: []
      })
    ]);

    const output = await enrich(baseInput, {
      llm,
      promptTemplate: promptTemplate()
    });

    expect(output).toEqual({
      enrichedNmd: baseInput.chunkText,
      characterMentions: ["Ember"],
      expressionDensity: 0
    });
  });

  it("rejects excessive directive density and falls back unchanged", async () => {
    const llm = fakeLlm([
      jsonResponse({
        enrichedNmd: "[emotion: curious][pace: 0.95]Ember peered out of the cave. [whispering]The wind whispered back.",
        characterMentions: ["Ember"]
      }),
      jsonResponse({
        enrichedNmd: "[emotion: curious][pace: 0.95]Ember peered out of the cave. [whispering]The wind whispered back.",
        characterMentions: ["Ember"]
      })
    ]);

    const output = await enrich(baseInput, {
      llm,
      promptTemplate: promptTemplate()
    });

    expect(output.enrichedNmd).toBe(baseInput.chunkText);
    expect(output.expressionDensity).toBe(0);
  });

  it("filters character mentions to known characters", async () => {
    const llm = fakeLlm([
      jsonResponse({
        enrichedNmd: "[emotion: curious]Ember peered out of the cave. The wind whispered back.",
        characterMentions: ["Ember", "Moon"]
      })
    ]);

    const output = await enrich(baseInput, {
      llm,
      promptTemplate: promptTemplate()
    });

    expect(output.characterMentions).toEqual(["Ember"]);
  });
});

describe("validateEnrichedNmd", () => {
  it("accepts exact prose preservation", () => {
    expect(validateEnrichedNmd(baseInput.chunkText, "[emotion: curious]Ember peered out of the cave. The wind whispered back.")).toMatchObject({
      ok: true,
      directiveCount: 1,
      sentenceCount: 2
    });
  });

  it("rejects prose drift", () => {
    expect(validateEnrichedNmd(baseInput.chunkText, "Ember peered outside the cave. The wind whispered back.")).toMatchObject({
      ok: false
    });
  });
});

describe("parseEnricherResponse", () => {
  it("parses fenced JSON", () => {
    expect(parseEnricherResponse(`\`\`\`json
{"enrichedNmd":"Hello.","characterMentions":[]}
\`\`\``)).toEqual({
      enrichedNmd: "Hello.",
      characterMentions: []
    });
  });

  it("returns null for invalid JSON", () => {
    expect(parseEnricherResponse("hello")).toBeNull();
  });
});

describe("buildEnricherPrompt", () => {
  it("injects input fields", () => {
    const prompt = buildEnricherPrompt(baseInput, promptTemplate(), "retry");
    expect(prompt).toContain(baseInput.chunkText);
    expect(prompt).toContain("Ember");
    expect(prompt).toContain("retry");
  });
});

function promptTemplate() {
  return [
    "{{chapterContext}}",
    "{{charactersJson}}",
    "{{previousChunkTail}}",
    "{{ageRange}}",
    "{{chunkText}}",
    "{{retryInstruction}}"
  ].join("\n");
}

function jsonResponse(value: unknown): string {
  return JSON.stringify(value);
}

function fakeLlm(responses: string[]) {
  class FakeLlm implements PipelineLlmClient {
    readonly requests: GenerateTextRequest[] = [];
    private responseIndex = 0;

    async generateText(request: GenerateTextRequest): Promise<GenerateTextResponse> {
      this.requests.push(request);
      const text = responses[this.responseIndex] ?? responses.at(-1) ?? "";
      this.responseIndex += 1;

      return {
        text,
        model: "fake"
      };
    }
  }

  return new FakeLlm();
}
