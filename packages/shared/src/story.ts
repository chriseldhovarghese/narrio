import type { TimestampLike } from "./types/_common.js";

export type AmbientId = "rain" | "hearth" | "ocean" | "wind" | "forest";
export type SourceFormat = "epub" | "txt" | "pdf" | "nmd";

export interface ParseProgress {
  phase: "pending" | "extracting" | "chunking" | "characters" | "embedding" | "done" | "failed";
  phaseProgress: number;
  overallProgress: number;
  startedAt: TimestampLike | null;
  updatedAt: TimestampLike;
  estimatedRemainingSec: number | null;
  stats: {
    chapters?: number;
    chunks?: number;
    characters?: number;
    embeddings?: number;
  };
  error: { phase: ParseProgress["phase"]; message: string; recoverable: boolean } | null;
}

export interface Chunk {
  id: string;
  storyId: string;
  chapterIdx: number;
  chapterTitle: string | null;
  chunkInChapterIdx: number;
  text: string;
  sentences: Sentence[];
  characterIds: string[];
  prevChunkId: string | null;
  nextChunkId: string | null;
  embedding: number[] | null;
  tokenCount: number;
  directives?: ChunkDirective[];
}

export interface ChunkDirective {
  offset: number;
  raw: string;
  kind: string;
  value: string | null;
}

export interface Sentence {
  idx: number;
  text: string;
  charStart: number;
  charEnd: number;
}

export interface Character {
  id: string;
  storyId: string;
  name: string;
  aliases: string[];
  description: string;
  firstAppearanceChunkId: string;
  voiceHint: string | null;
}

export interface ParseEvent {
  id: string;
  at: TimestampLike;
  phase: ParseProgress["phase"];
  message: string;
  severity: "info" | "warn" | "error";
}
