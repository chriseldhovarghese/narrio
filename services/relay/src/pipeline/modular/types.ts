import type { ModuleSpec, Mood } from "@narrio/shared";
import type { PipelineLlmClient } from "../llm/vertex.js";

export interface ModularizerInput {
  nmd: string;
  storyId: string;
  targetDurationSec?: number;
}

export interface ModularizerOptions {
  llm?: PipelineLlmClient;
  maxOutputTokens?: number;
}

export interface LlmModuleSlice {
  name: string;
  summary: string;
  mood: Mood;
  characters: string[];
  startNmdIndex: number;
  endNmdIndex: number;
}

export interface ModularizerPromptInput {
  nmd: string;
  storyId: string;
  targetDurationSec: number;
  minDurationSec: number;
  maxDurationSec: number;
}

export type ModularizerResult = ModuleSpec[];

export interface TextUnit {
  start: number;
  end: number;
  wordCount: number;
}
