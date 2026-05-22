import type {
  AgeRange,
  Mood,
  Story,
  StoryProgress,
  StorySource,
  StoryStatus,
  TimestampLike
} from "@narrio/shared";
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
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
    orderBy("createdAt", "desc"),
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
  const data = docSnap.data() as Record<string, unknown>;
  return {
    id: docSnap.id,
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
    finalNmd: stringValue(data["finalNmd"]),
    estimatedDurationSec: numberValue(data["estimatedDurationSec"]),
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

export const mockLibraryStories: LibraryStory[] = [
  {
    id: "mock-story-lighthouse",
    uid: "local-preview",
    title: "The Lighthouse Under the Bed",
    synopsis: "A quiet bedtime adventure about a small keeper guiding sleepy ships across a moonlit room.",
    coverImageUrl:
      "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1200 1800'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop stop-color='%23242944'/%3E%3Cstop offset='1' stop-color='%23b8a7ff'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='1200' height='1800' fill='url(%23g)'/%3E%3Ccircle cx='900' cy='360' r='230' fill='%23fff' opacity='.14'/%3E%3Ctext x='600' y='820' text-anchor='middle' font-family='Georgia' font-size='420' fill='%23f5f2ff'%3EL%3C/text%3E%3Ctext x='600' y='1280' text-anchor='middle' font-family='Arial' font-size='74' fill='%23f5f2ff'%3ELighthouse%3C/text%3E%3C/svg%3E",
    coverStoragePath: null,
    tags: ["bedtime", "gentle"],
    mood: "bedtime",
    ageRange: "5-7",
    status: "READY",
    source: "create",
    jobId: "mock-job-lighthouse",
    finalNmd: "",
    estimatedDurationSec: 540,
    moduleCount: 3,
    progress: { moduleId: "module-002", positionSec: 112 },
    lastPlayedAt: new Date(Date.now() - 1000 * 60 * 40),
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24),
    updatedAt: new Date(Date.now() - 1000 * 60 * 35)
  },
  {
    id: "mock-story-orchard",
    uid: "local-preview",
    title: "Orchard of Clockwork Bees",
    synopsis: "A playful mystery where every golden apple ticks, hums, and remembers a secret.",
    coverImageUrl:
      "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1200 1800'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop stop-color='%23263d2f'/%3E%3Cstop offset='1' stop-color='%23f2c94c'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='1200' height='1800' fill='url(%23g)'/%3E%3Ccircle cx='250' cy='1360' r='280' fill='%23fff' opacity='.12'/%3E%3Ctext x='600' y='820' text-anchor='middle' font-family='Georgia' font-size='420' fill='%23fff9df'%3EO%3C/text%3E%3Ctext x='600' y='1280' text-anchor='middle' font-family='Arial' font-size='74' fill='%23fff9df'%3EOrchard%3C/text%3E%3C/svg%3E",
    coverStoragePath: null,
    tags: ["mystery", "playful"],
    mood: "playful",
    ageRange: "7-9",
    status: "READY",
    source: "create",
    jobId: "mock-job-orchard",
    finalNmd: "",
    estimatedDurationSec: 780,
    moduleCount: 5,
    progress: null,
    lastPlayedAt: null,
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 8),
    updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 8)
  },
  {
    id: "mock-story-cinder",
    uid: "local-preview",
    title: "Cinder Station",
    synopsis: "A dramatic railway tale being shaped into its first listenable modules.",
    coverImageUrl:
      "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1200 1800'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop stop-color='%23202632'/%3E%3Cstop offset='1' stop-color='%23d14f3f'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='1200' height='1800' fill='url(%23g)'/%3E%3Ccircle cx='940' cy='330' r='260' fill='%23fff' opacity='.1'/%3E%3Ctext x='600' y='820' text-anchor='middle' font-family='Georgia' font-size='420' fill='%23f8f4ee'%3EC%3C/text%3E%3Ctext x='600' y='1280' text-anchor='middle' font-family='Arial' font-size='74' fill='%23f8f4ee'%3ECinder%3C/text%3E%3C/svg%3E",
    coverStoragePath: null,
    tags: ["dramatic"],
    mood: "dramatic",
    ageRange: "9-12",
    status: "MODULARIZING",
    source: "import",
    jobId: "mock-job-cinder",
    finalNmd: "",
    estimatedDurationSec: 0,
    moduleCount: 0,
    progress: null,
    lastPlayedAt: null,
    createdAt: new Date(Date.now() - 1000 * 60 * 12),
    updatedAt: new Date(Date.now() - 1000 * 60 * 3)
  }
];
