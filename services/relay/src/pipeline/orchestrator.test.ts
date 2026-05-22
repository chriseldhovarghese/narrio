import { describe, expect, it, vi } from "vitest";
import {
  assembleTrackBNmd,
  buildCharacterVoiceProfiles,
  runTrackAGenerate,
  runTrackBImport,
  splitTextForEnrichment,
  type TrackAGenerateJob,
  type TrackBImportJob
} from "./orchestrator.js";
import type { StructurerOutput } from "./agents/structurer.js";
import type { ValidatorOutput } from "./agents/validator.js";

const job: TrackBImportJob = {
  id: "job_1",
  uid: "user_1",
  track: "import",
  status: "PENDING",
  fileName: "moon-cave.pdf",
  ageRange: "5-7",
  defaultVoice: "narrator-warm",
  defaultPace: 1,
  defaultMood: "cozy",
  defaultSoundscape: "hearth"
};

describe("splitTextForEnrichment", () => {
  it("splits text on paragraph boundaries", () => {
    expect(splitTextForEnrichment("One.\n\nTwo.\n\nThree.", 12)).toEqual(["One.\n\nTwo.", "Three."]);
  });
});

describe("assembleTrackBNmd", () => {
  it("creates parseable NMD for an imported story", () => {
    const nmd = assembleTrackBNmd(job, ["[emotion: curious]Ember looked up."]);

    expect(nmd).toContain("title: moon cave");
    expect(nmd).toContain("defaultSoundscape: hearth");
    expect(nmd).toContain("# Chapter 1: Imported Story");
  });
});

const trackAJob: TrackAGenerateJob = {
  id: "gen_1",
  uid: "user_1",
  track: "generate",
  status: "PENDING",
  ageRange: "5-9",
  defaultVoice: "narrator-warm",
  defaultPace: 1.0,
  defaultMood: "cozy",
  title: "The Curious Dragon"
};

const APPROVED_NMD = `---
title: The Curious Dragon
author: AI Studio
ageRange: 5-9
defaultVoice: narrator-warm
defaultPace: 1.0
defaultMood: cozy
---

# Chapter 1: The Cave

Ember opened her eyes in the cool cave.

# Chapter 2: The Storm

Outside, the wind shook the trees.`;

describe("runTrackAGenerate", () => {
  it("runs Structurer → Validator(approve) → Enricher → Compiler and emits expected statuses", async () => {
    const structureChunk = vi.fn(
      async (): Promise<StructurerOutput> => ({
        nmd: APPROVED_NMD,
        warnings: [],
        metadata: { chapterCount: 2, wordCount: 30, detectedCharacters: ["Ember"] }
      })
    );
    const validateChunk = vi.fn(
      async (): Promise<ValidatorOutput> => ({
        decision: "approve",
        checks: { coherenceOk: true, vocabularyOk: true, structureOk: true, wordCountOk: true },
        issues: []
      })
    );
    const enrichChunk = vi.fn(async (input) => ({
      enrichedNmd: `[emotion: curious]${input.chunkText}`,
      characterMentions: [],
      expressionDensity: 0.5
    }));

    const result = await runTrackAGenerate({
      job: trackAJob,
      rawNarrative: "A bedtime story about Ember the dragon and a stormy night.",
      structureChunk,
      validateChunk,
      enrichChunk,
      now: () => new Date("2026-05-21T09:00:00.000Z")
    });

    expect(structureChunk).toHaveBeenCalledOnce();
    expect(result.job.status).toBe("DONE");
    expect(result.needsReview).toBe(false);
    expect(result.rerunCount).toBe(0);
    expect(result.enrichedNmd).toContain("[emotion: curious]Ember opened");
    expect(enrichChunk.mock.calls[0]?.[0].characters).toEqual([
      {
        name: "Ember",
        voiceHint: "Bella",
        description: "Story character assigned to ElevenLabs voice alias Bella."
      }
    ]);
    expect(result.compiled.ssml).toContain("<speak>");
    expect(result.events.map((event) => event.status)).toEqual([
      "STRUCTURING",
      "VALIDATING",
      "ENRICHING",
      "COMPILING",
      "DONE"
    ]);
  });

  it("uses Validator auto_fix output when provided", async () => {
    const validateChunk = vi.fn(
      async (): Promise<ValidatorOutput> => ({
        decision: "auto_fix",
        fixedNmd: APPROVED_NMD,
        checks: { coherenceOk: true, vocabularyOk: true, structureOk: true, wordCountOk: true },
        issues: []
      })
    );

    const result = await runTrackAGenerate({
      job: trackAJob,
      rawNarrative: "A story.",
      structureChunk: async () => ({
        nmd: APPROVED_NMD,
        warnings: [],
        metadata: { chapterCount: 2, wordCount: 30, detectedCharacters: [] }
      }),
      validateChunk,
      enrichChunk: async (input) => ({
        enrichedNmd: input.chunkText,
        characterMentions: [],
        expressionDensity: 0
      })
    });

    expect(result.job.status).toBe("DONE");
    expect(result.events.some((event) => event.message.includes("auto-fixed"))).toBe(true);
  });

  it("retries Structurer when Validator rejects, up to maxStructurerReruns", async () => {
    let structureCalls = 0;
    const structureChunk = vi.fn(async () => {
      structureCalls += 1;
      return {
        nmd: APPROVED_NMD,
        warnings: [],
        metadata: { chapterCount: 2, wordCount: 30, detectedCharacters: [] }
      };
    });
    let validateCalls = 0;
    const validateChunk = vi.fn(async () => {
      validateCalls += 1;
      if (validateCalls === 1)
        return {
          decision: "rerun_structurer",
          rerunInstructions: "Chapter 1 is too thin.",
          checks: { coherenceOk: false, vocabularyOk: true, structureOk: true, wordCountOk: true },
          issues: []
        } as ValidatorOutput;
      return {
        decision: "approve",
        checks: { coherenceOk: true, vocabularyOk: true, structureOk: true, wordCountOk: true },
        issues: []
      } as ValidatorOutput;
    });

    const result = await runTrackAGenerate({
      job: trackAJob,
      rawNarrative: "A story.",
      structureChunk,
      validateChunk,
      enrichChunk: async (input) => ({
        enrichedNmd: input.chunkText,
        characterMentions: [],
        expressionDensity: 0
      })
    });

    expect(structureCalls).toBe(2);
    expect(result.rerunCount).toBe(1);
    expect(result.job.status).toBe("DONE");
  });

  it("marks the job NEEDS_REVIEW when Validator never approves", async () => {
    const validateChunk = vi.fn(
      async (): Promise<ValidatorOutput> => ({
        decision: "rerun_structurer",
        rerunInstructions: "Still incoherent.",
        checks: { coherenceOk: false, vocabularyOk: true, structureOk: true, wordCountOk: true },
        issues: []
      })
    );

    const result = await runTrackAGenerate({
      job: trackAJob,
      rawNarrative: "A story.",
      structureChunk: async () => ({
        nmd: APPROVED_NMD,
        warnings: [],
        metadata: { chapterCount: 2, wordCount: 30, detectedCharacters: [] }
      }),
      validateChunk,
      enrichChunk: async (input) => ({
        enrichedNmd: input.chunkText,
        characterMentions: [],
        expressionDensity: 0
      }),
      maxStructurerReruns: 2
    });

    expect(result.needsReview).toBe(true);
    expect(result.job.status).toBe("NEEDS_REVIEW");
    expect(result.events.map((event) => event.status)).toContain("NEEDS_REVIEW");
  });
});

describe("buildCharacterVoiceProfiles", () => {
  it("assigns detected characters to configured non-default ElevenLabs voice aliases", () => {
    expect(
      buildCharacterVoiceProfiles(["Ember", "Mira"], {
        ELEVENLABS_VOICE_ID_DEFAULT: "voice-george",
        ELEVENLABS_VOICE_MAP_JSON: JSON.stringify({
          default: "voice-george",
          narrator: "voice-george",
          George: "voice-george",
          Bella: "voice-bella",
          Roger: "voice-roger"
        })
      })
    ).toEqual([
      {
        name: "Ember",
        voiceHint: "Bella",
        description: "Story character assigned to ElevenLabs voice alias Bella."
      },
      {
        name: "Mira",
        voiceHint: "Roger",
        description: "Story character assigned to ElevenLabs voice alias Roger."
      }
    ]);
  });
});

describe("runTrackBImport", () => {
  it("extracts, enriches, compiles, and emits Track B status events", async () => {
    const result = await runTrackBImport({
      job,
      file: new Uint8Array([1, 2, 3]),
      extraction: {
        parser: {
          async parse() {
            return {
              pages: [
                {
                  pageNumber: 1,
                  text: "Ember looked up at the moon. The cave was quiet."
                }
              ]
            };
          }
        },
        minTextCharactersPerPage: 10
      },
      async enrichChunk(input) {
        return {
          enrichedNmd: `[emotion: curious]${input.chunkText}`,
          characterMentions: [],
          expressionDensity: 0.5
        };
      },
      now: () => new Date("2026-05-21T08:00:00.000Z")
    });

    expect(result.job.status).toBe("DONE");
    expect(result.nmd).toContain("[emotion: curious]Ember looked up at the moon.");
    expect(result.compiled.ssml).toContain("<speak>");
    expect(result.events.map((event) => event.status)).toEqual(["EXTRACTING", "ENRICHING", "COMPILING", "DONE"]);
  });
});
