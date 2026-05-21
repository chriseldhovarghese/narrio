import type { AgeRange, Mood, TimestampLike } from "./_common.js";

export type StoryStatus =
  | "DRAFT"
  | "MODULARIZING"
  | "READY"
  | "FAILED"
  | "ARCHIVED";

export type StorySource = "create" | "import";

export interface StoryProgress {
  moduleId: string;
  positionSec: number;
}

export interface Story {
  id: string;
  uid: string;
  title: string;
  synopsis: string;
  coverImageUrl: string;
  coverStoragePath: string | null;
  tags: string[];
  mood: Mood;
  ageRange: AgeRange;
  status: StoryStatus;
  source: StorySource;
  jobId: string;
  finalNmd: string;
  estimatedDurationSec: number;
  moduleCount: number;
  progress: StoryProgress | null;
  lastPlayedAt: TimestampLike | null;
  createdAt: TimestampLike;
  updatedAt: TimestampLike;
}

export type StoryCreateInput = Omit<
  Story,
  "id" | "createdAt" | "updatedAt" | "lastPlayedAt" | "progress" | "moduleCount" | "estimatedDurationSec"
> & {
  moduleCount?: number;
  estimatedDurationSec?: number;
};
