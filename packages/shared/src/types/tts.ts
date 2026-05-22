export type VoiceStyle =
  | "neutral"
  | "dramatic"
  | "calm"
  | "playful"
  | "ominous"
  | "warm"
  | "whispered";

export interface VoiceParams {
  voiceId: string;
  paceMultiplier: number;
  style?: VoiceStyle;
  pitchShiftSemitones?: number;
}

export interface WordTiming {
  word: string;
  startSec: number;
  endSec: number;
}

export interface SentenceTiming {
  text: string;
  startSec: number;
  endSec: number;
  wordCount: number;
}

export interface TtsRequest {
  ssml: string;
  voice: VoiceParams;
  storyId: string;
  moduleId: string;
}

export type TtsResponseSegmentKind = "narration" | "sfx";

export interface TtsResponseSegment {
  kind: TtsResponseSegmentKind;
  audioUrl: string;
  audioStoragePath: string;
  durationSec: number;
  prompt?: string;
}

export interface TtsResponse {
  audioUrl: string;
  audioStoragePath: string;
  durationSec: number;
  hash: string;
  segments?: TtsResponseSegment[];
  wordTimings?: WordTiming[];
  sentenceTimings?: SentenceTiming[];
}

export const DEFAULT_VOICE_PARAMS: VoiceParams = {
  voiceId: "default",
  paceMultiplier: 1.0,
  style: "neutral"
};
