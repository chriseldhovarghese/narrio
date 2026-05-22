import type { Mood, TimestampLike } from "./_common.js";
import type { VoiceParams, WordTiming, SentenceTiming } from "./tts.js";

export type ModuleStatus =
  | "PENDING"
  | "RENDERING"
  | "READY"
  | "STALE"
  | "FAILED";

export interface ModuleBridges {
  intro: string;
  outro: string;
}

export type ModuleAudioSegmentKind = "narration" | "sfx";

export interface ModuleAudioSegment {
  kind: ModuleAudioSegmentKind;
  url: string;
  storagePath: string;
  durationSec: number;
  prompt?: string;
}

export interface ModuleAudio {
  url: string;
  storagePath: string;
  hash: string;
  durationSec: number;
  segments?: ModuleAudioSegment[];
  wordTimings?: WordTiming[];
  sentenceTimings?: SentenceTiming[];
  renderedAt: TimestampLike;
}

/**
 * The output of Pipeline 4 (Modularizer) — a pure description of a module
 * before bridges, SSML, and audio are produced.
 */
export interface ModuleSpec {
  order: number;
  name: string;
  summary: string;
  mood: Mood;
  characters: string[];
  startNmdIndex: number;
  endNmdIndex: number;
  bodyNmd: string;
}

/**
 * The persisted module document at `stories/{storyId}/modules/{moduleId}`.
 */
export interface Module {
  id: string;
  storyId: string;
  order: number;
  name: string;
  summary: string;
  mood: Mood;
  characters: string[];
  startNmdIndex: number;
  endNmdIndex: number;
  bodyNmd: string;
  bridges: ModuleBridges | null;
  ssmlScript: string | null;
  audio: ModuleAudio | null;
  status: ModuleStatus;
  voiceParams: VoiceParams | null;
  errorMessage: string | null;
  createdAt: TimestampLike;
  updatedAt: TimestampLike;
}

export const MODULE_TARGET_DURATION_SEC = 180; // ~3 minutes
export const MODULE_MIN_DURATION_SEC = 60;
export const MODULE_MAX_DURATION_SEC = 480;
