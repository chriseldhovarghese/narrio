import { describe, expect, it } from "vitest";
import { BudgetGuard } from "../budget.js";
import type { GenerateTextRequest, GenerateTextResponse, PipelineLlmClient } from "../llm/vertex.js";
import { generateAnimatedCoverSvg, loadPixelSvgAnimationSkillPrompt } from "./coverArtAgent.js";

function fakeLlm(text: string): PipelineLlmClient {
  return {
    async generateText(_request: GenerateTextRequest): Promise<GenerateTextResponse> {
      return {
        text,
        model: "gemini-3.1-flash-lite-preview",
        inputTokens: 100,
        outputTokens: 200
      };
    }
  };
}

describe("generateAnimatedCoverSvg", () => {
  it("loads the pixel SVG animation skill file into the model prompt", async () => {
    let prompt = "";
    const llm: PipelineLlmClient = {
      async generateText(request: GenerateTextRequest): Promise<GenerateTextResponse> {
        prompt = request.prompt;
        return {
          text: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900"><rect width="1600" height="900"/></svg>',
          model: "gemini-3.1-flash-lite-preview"
        };
      }
    };

    await generateAnimatedCoverSvg(
      {
        storyId: "story-1",
        title: "The Moonlit Oven",
        synopsis: "A robot learns the patient science of baking.",
        mood: "cozy"
      },
      { llm, maxAttempts: 1 }
    );

    const skill = await loadPixelSvgAnimationSkillPrompt();
    expect(skill).toContain("# Pixel Story Illustrator");
    expect(prompt).toContain("# Pixel Story Illustrator");
    expect(prompt).toContain('viewBox="0 0 1600 900"');
  });

  it("returns sanitized animated SVG and charges budget", async () => {
    const budget = new BudgetGuard({ limitUsd: 0.01 });
    const result = await generateAnimatedCoverSvg(
      {
        storyId: "story-1",
        title: "The Moonlit Oven",
        synopsis: "A robot learns the patient science of baking.",
        mood: "cozy"
      },
      {
        budget,
        llm: fakeLlm(`
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" onclick="alert(1)">
            <circle cx="800" cy="450" r="120">
              <animate attributeName="opacity" values="0.4;1;0.4" dur="18s" repeatCount="indefinite"/>
            </circle>
          </svg>
        `)
      }
    );

    expect(result.svg).toContain("<animate");
    expect(result.svg).not.toContain("onclick");
    expect(result.droppedPatterns).toContain("event-handler");
    expect(budget.snapshot().charges).toHaveLength(1);
  });

  it("retries sanitizer-level failures with a fresh model attempt", async () => {
    let calls = 0;
    const llm: PipelineLlmClient = {
      async generateText(): Promise<GenerateTextResponse> {
        calls += 1;
        return {
          text:
            calls === 1
              ? "not svg"
              : '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900"><rect width="1600" height="900"/></svg>',
          model: "gemini-3.1-flash-lite-preview"
        };
      }
    };

    const result = await generateAnimatedCoverSvg(
      {
        storyId: "story-1",
        title: "The Moonlit Oven",
        synopsis: "",
        mood: "neutral"
      },
      { llm, maxAttempts: 2 }
    );

    expect(calls).toBe(2);
    expect(result.svg).toContain("<rect");
  });
});
