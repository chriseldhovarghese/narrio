import { readFile } from "node:fs/promises";
import type { AgentEvent, Mood } from "@narrio/shared";
import { errorEvent } from "@narrio/shared";
import { createVertexGeminiClient, type PipelineLlmClient } from "../llm/vertex.js";
import { retryWithBackoff } from "../retry.js";
import type { BudgetGuard } from "../budget.js";
import { buildCoverPrompt } from "./prompts.js";
import { sanitizeCoverSvg, SvgSanitizeError } from "./svgSanitize.js";

export interface CoverArtAgentInput {
  storyId: string;
  title: string;
  synopsis: string;
  mood?: Mood;
  ageRange?: string;
}

export interface CoverArtAgentOptions {
  llm?: PipelineLlmClient;
  budget?: BudgetGuard;
  onEvent?: (event: AgentEvent) => void;
  llmRetryAttempts?: number;
  maxAttempts?: number;
  /** Override the runtime pixel SVG animation skill text. */
  animationSkill?: string;
  /** Tweak Gemini sampling. Defaults: temperature 0.92, maxTokens 12000. */
  temperature?: number;
  maxOutputTokens?: number;
}

export interface CoverArtAgentResult {
  svg: string;
  bytes: number;
  /** Names of patterns the sanitizer stripped. Empty when the model behaved. */
  droppedPatterns: string[];
}

const DEFAULT_MAX_ATTEMPTS = 2;

export async function generateAnimatedCoverSvg(
  input: CoverArtAgentInput,
  options: CoverArtAgentOptions = {}
): Promise<CoverArtAgentResult> {
  const llm = options.llm ?? createVertexGeminiClient();
  const maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  const mood: Mood = (input.mood ?? "neutral") as Mood;
  const animationSkill = options.animationSkill ?? await loadPixelSvgAnimationSkillPrompt();
  const promptInput = {
    title: input.title,
    synopsis: input.synopsis,
    mood,
    ...(input.ageRange ? { ageRange: input.ageRange } : {}),
    pixelSvgAnimationSkill: animationSkill
  };
  const prompt = buildCoverPrompt(promptInput);

  let lastError: unknown = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const response = await retryWithBackoff(
      () =>
        llm.generateText({
          model: "gemini-flash",
          prompt,
          temperature: options.temperature ?? 0.92,
          maxOutputTokens: options.maxOutputTokens ?? 12000
        }),
      {
        agentName: "coverArtAgent",
        maxAttempts: options.llmRetryAttempts ?? 3,
        ...(options.onEvent ? { onRetry: options.onEvent } : {})
      }
    );
    options.budget?.charge({
      modelName: response.model,
      inputTokens: response.inputTokens ?? Math.ceil(prompt.length / 4),
      outputTokens: response.outputTokens ?? Math.ceil(response.text.length / 4),
      agentName: "coverArtAgent"
    });

    try {
      const result = sanitizeCoverSvg(response.text);
      return {
        svg: result.svg,
        bytes: result.bytes,
        droppedPatterns: result.dropped
      };
    } catch (caught) {
      lastError = caught;
      if (caught instanceof SvgSanitizeError) {
        options.onEvent?.(
          errorEvent("coverArtAgent", `sanitize-fail attempt ${attempt}: ${caught.message}`, true)
        );
        continue;
      }
      throw caught;
    }
  }

  throw new Error(
    `coverArtAgent failed after ${maxAttempts} attempts: ${
      lastError instanceof Error ? lastError.message : String(lastError)
    }`
  );
}

export async function loadPixelSvgAnimationSkillPrompt(): Promise<string> {
  try {
    return await readFile(new URL("./pixel-svg-animation.skill.md", import.meta.url), "utf8");
  } catch (caught) {
    const detail = caught instanceof Error ? caught.message : String(caught);
    throw new Error(`Cover art skill file pixel-svg-animation.skill.md is required: ${detail}`);
  }
}
