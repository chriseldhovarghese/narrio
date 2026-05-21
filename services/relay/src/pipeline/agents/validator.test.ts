import { describe, expect, it } from "vitest";
import { parseValidatorResponse, validate } from "./validator.js";
import type { GenerateTextRequest, GenerateTextResponse, PipelineLlmClient } from "../llm/vertex.js";

function fakeLlm(response: GenerateTextResponse | string): PipelineLlmClient {
  return {
    async generateText(_request: GenerateTextRequest): Promise<GenerateTextResponse> {
      if (typeof response === "string") return { text: response, model: "gemini-flash" };
      return response;
    }
  };
}

const VALID_NMD = `---
title: The Curious Dragon
author: AI Studio
ageRange: 5-9
defaultVoice: narrator-warm
defaultPace: 1.0
defaultMood: cozy
---

# Chapter 1: The Cave

Deep inside a quiet mountain, a small dragon named Ember opened her eyes.`;

describe("parseValidatorResponse", () => {
  it("parses an approve response", () => {
    const raw = JSON.stringify({
      decision: "approve",
      checks: { coherenceOk: true, vocabularyOk: true, structureOk: true, wordCountOk: true },
      issues: []
    });
    expect(parseValidatorResponse(raw)?.decision).toBe("approve");
  });

  it("returns null for an unrecognized decision", () => {
    expect(parseValidatorResponse(JSON.stringify({ decision: "nope" }))).toBeNull();
  });
});

describe("validate", () => {
  it("approves clean NMD", async () => {
    const llm = fakeLlm(
      JSON.stringify({
        decision: "approve",
        checks: { coherenceOk: true, vocabularyOk: true, structureOk: true, wordCountOk: true },
        issues: []
      })
    );

    const result = await validate({ nmd: VALID_NMD, ageRange: "5-9" }, { llm });
    expect(result.decision).toBe("approve");
    expect(result.checks.structureOk).toBe(true);
  });

  it("returns a rerun decision when local checks fail", async () => {
    const llm = fakeLlm("ignored");
    const broken = "no frontmatter no chapters";
    const result = await validate({ nmd: broken, ageRange: "5-9" }, { llm });
    expect(result.decision).toBe("rerun_structurer");
    expect(result.checks.structureOk).toBe(false);
    expect(result.issues.some((issue) => issue.severity === "error")).toBe(true);
  });

  it("flags word count drift as a warning", async () => {
    const llm = fakeLlm(
      JSON.stringify({
        decision: "approve",
        checks: { coherenceOk: true, vocabularyOk: true, structureOk: true, wordCountOk: false },
        issues: []
      })
    );
    const result = await validate({ nmd: VALID_NMD, ageRange: "5-9", targetWordCount: 5000 }, { llm });
    expect(result.checks.wordCountOk).toBe(false);
    expect(result.issues.some((issue) => issue.message.includes("Word count"))).toBe(true);
  });

  it("falls back to rerun when auto_fix returns broken NMD", async () => {
    const llm = fakeLlm(
      JSON.stringify({
        decision: "auto_fix",
        fixedNmd: "totally broken",
        checks: { coherenceOk: true, vocabularyOk: true, structureOk: true, wordCountOk: true },
        issues: []
      })
    );
    const result = await validate({ nmd: VALID_NMD, ageRange: "5-9" }, { llm });
    expect(result.decision).toBe("rerun_structurer");
    expect(result.issues.some((issue) => issue.severity === "error")).toBe(true);
  });

  it("returns rerun when LLM output is unparseable", async () => {
    const llm = fakeLlm("not json");
    const result = await validate({ nmd: VALID_NMD, ageRange: "5-9" }, { llm });
    expect(result.decision).toBe("rerun_structurer");
    expect(result.issues.some((issue) => issue.message.includes("not valid JSON"))).toBe(true);
  });
});
