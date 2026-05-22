import type {
  AgeRange,
  Mood,
  Story,
  StoryProgress,
  StorySource,
  StoryStatus,
  TimestampLike
} from "@narrio/shared";
import { httpsCallable } from "firebase/functions";
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
  type QueryDocumentSnapshot,
  type Unsubscribe
} from "firebase/firestore";
import { ensureAnonymousUser, getFirebase } from "./firebase.js";

export type LibraryStory = Story;

export interface LibrarySubscriptionHandlers {
  onStories: (stories: LibraryStory[]) => void;
  onError: (error: Error) => void;
}

const STORY_STATUSES = new Set<StoryStatus>([
  "DRAFT",
  "MODULARIZING",
  "READY",
  "FAILED",
  "ARCHIVED"
]);

const MOODS = new Set<Mood>([
  "cozy",
  "dramatic",
  "whispered",
  "bedtime",
  "playful",
  "ominous",
  "warm",
  "calm",
  "neutral"
]);

const AGE_RANGES = new Set<AgeRange>(["3-5", "5-7", "7-9", "9-12", "12+", "all"]);

export async function subscribeToLibraryStories(
  handlers: LibrarySubscriptionHandlers
): Promise<Unsubscribe> {
  const user = await ensureAnonymousUser();
  const { firestore } = getFirebase();
  const storiesQuery = query(
    collection(firestore, "stories"),
    where("uid", "==", user.uid),
    limit(60)
  );

  return onSnapshot(
    storiesQuery,
    (snapshot) => {
      handlers.onStories(snapshot.docs.map(fromStoryDocument));
    },
    (error) => {
      handlers.onError(error instanceof Error ? error : new Error(String(error)));
    }
  );
}

export async function deleteLibraryStory(storyId: string): Promise<void> {
  await ensureAnonymousUser();
  const { functions } = getFirebase();
  const callable = httpsCallable<{ storyId: string }, { ok: boolean; deletedDocuments: number }>(
    functions,
    "deleteStory"
  );
  const result = await callable({ storyId });
  if (!result.data.ok) {
    throw new Error("Story could not be deleted.");
  }
}

export function timestampToDate(value: TimestampLike | null): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof value.seconds === "number") {
    return new Date(value.seconds * 1000 + Math.floor(value.nanoseconds / 1_000_000));
  }
  return null;
}

export function timestampToMillis(value: TimestampLike | null): number {
  return timestampToDate(value)?.getTime() ?? 0;
}

function fromStoryDocument(docSnap: QueryDocumentSnapshot): LibraryStory {
  return storyFromDocumentData(docSnap.id, docSnap.data() as Record<string, unknown>);
}

export function storyFromDocumentData(id: string, data: Record<string, unknown>): LibraryStory {
  const estimatedDurationSec = numberValue(data["estimatedDurationSec"] ?? data["estimatedDurationSeconds"]);
  return {
    id,
    uid: stringValue(data["uid"]),
    title: stringValue(data["title"], "Untitled Story"),
    synopsis: stringValue(data["synopsis"]),
    coverImageUrl: stringValue(data["coverImageUrl"]),
    coverStoragePath: nullableString(data["coverStoragePath"]),
    tags: stringArray(data["tags"]),
    mood: moodValue(data["mood"]),
    ageRange: ageRangeValue(data["ageRange"]),
    status: storyStatusValue(data["status"]),
    source: sourceValue(data["source"]),
    jobId: stringValue(data["jobId"]),
    finalNmd: stringValue(data["finalNmd"]) || stringValue(data["finalNmdPreview"]),
    finalNmdPreview: stringValue(data["finalNmdPreview"]),
    finalNmdPath: nullableString(data["finalNmdPath"]),
    finalNmdBucket: nullableString(data["finalNmdBucket"]),
    finalNmdManifestPath: nullableString(data["finalNmdManifestPath"]),
    finalNmdManifestBucket: nullableString(data["finalNmdManifestBucket"]),
    ssmlPath: nullableString(data["ssmlPath"]),
    ssmlBucket: nullableString(data["ssmlBucket"]),
    contentHash: nullableString(data["contentHash"]),
    contentVersion: numberValue(data["contentVersion"]),
    contentCharCount: numberValue(data["contentCharCount"]),
    contentWordCount: numberValue(data["contentWordCount"]),
    estimatedDurationSec,
    moduleCount: numberValue(data["moduleCount"]),
    progress: progressValue(data["progress"]),
    lastPlayedAt: timestampValue(data["lastPlayedAt"]),
    createdAt: timestampValue(data["createdAt"]) ?? new Date(0),
    updatedAt: timestampValue(data["updatedAt"]) ?? new Date(0)
  };
}

function timestampValue(value: unknown): TimestampLike | null {
  if (value instanceof Date) return value;
  if (hasToDate(value)) return value.toDate();
  if (hasSeconds(value)) {
    return {
      seconds: value.seconds,
      nanoseconds: typeof value.nanoseconds === "number" ? value.nanoseconds : 0
    };
  }
  return null;
}

function progressValue(value: unknown): StoryProgress | null {
  if (typeof value !== "object" || value === null) return null;
  const progress = value as Record<string, unknown>;
  const moduleId = progress["moduleId"];
  const positionSec = progress["positionSec"];
  if (typeof moduleId !== "string" || typeof positionSec !== "number") return null;
  return { moduleId, positionSec };
}

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

function nullableString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function stringValue(value: unknown, fallback = ""): string {
  return typeof value === "string" && value.trim().length > 0 ? value : fallback;
}

function numberValue(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function storyStatusValue(value: unknown): StoryStatus {
  return STORY_STATUSES.has(value as StoryStatus) ? (value as StoryStatus) : "DRAFT";
}

function moodValue(value: unknown): Mood {
  return MOODS.has(value as Mood) ? (value as Mood) : "neutral";
}

function ageRangeValue(value: unknown): AgeRange {
  return AGE_RANGES.has(value as AgeRange) ? (value as AgeRange) : "all";
}

function sourceValue(value: unknown): StorySource {
  return value === "import" ? "import" : "create";
}

function hasToDate(value: unknown): value is { toDate: () => Date } {
  return typeof value === "object" && value !== null && typeof (value as { toDate?: unknown }).toDate === "function";
}

function hasSeconds(value: unknown): value is { seconds: number; nanoseconds?: number } {
  return typeof value === "object" && value !== null && typeof (value as { seconds?: unknown }).seconds === "number";
}
