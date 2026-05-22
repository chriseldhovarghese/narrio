import { FieldValue, type Firestore } from "firebase-admin/firestore";
import type { Storage } from "firebase-admin/storage";
import type { Story, StorySource } from "@narrio/shared";
import { createStoryCoverArt, type StoryCoverArtOptions } from "./coverArt.js";
import { extractTitleSynopsis } from "./extractTitleSynopsis.js";

export type FinalizedJobStatus = "DONE" | "FINALIZED";

export interface CreateStoryFromJobOptions {
  firestore: Firestore;
  storage?: Storage;
  jobId: string;
  now?: () => Date;
  coverGenerator?: StoryCoverArtOptions["animatedGenerator"];
}

export interface CreateStoryFromJobResult {
  storyId: string;
  created: boolean;
  reason?: "already-linked" | "not-finalized" | "missing-nmd" | "missing-job";
}

interface GenerationJobData {
  uid?: unknown;
  status?: unknown;
  track?: unknown;
  storyId?: unknown;
  sessionId?: unknown;
  enrichedNmd?: unknown;
  finalNmd?: unknown;
  nmd?: unknown;
  preferences?: unknown;
  fileName?: unknown;
}

const FINALIZED_STATUSES = new Set<string>(["DONE", "FINALIZED"]);

export async function createStoryFromJob(
  options: CreateStoryFromJobOptions
): Promise<CreateStoryFromJobResult> {
  const jobRef = options.firestore.collection("generationJobs").doc(options.jobId);
  const jobSnap = await jobRef.get();

  if (!jobSnap.exists) {
    return { storyId: "", created: false, reason: "missing-job" };
  }

  const job = jobSnap.data() as GenerationJobData;
  if (typeof job.storyId === "string" && job.storyId.trim()) {
    return { storyId: job.storyId, created: false, reason: "already-linked" };
  }

  if (!FINALIZED_STATUSES.has(String(job.status ?? ""))) {
    return { storyId: "", created: false, reason: "not-finalized" };
  }

  const uid = String(job.uid ?? "").trim();
  const finalNmd = resolveFinalNmd(job);
  if (!uid || !finalNmd.trim()) {
    return { storyId: "", created: false, reason: "missing-nmd" };
  }

  const storyRef = options.firestore.collection("stories").doc();
  const metadata = extractTitleSynopsis(finalNmd, fallbackTitleFromJob(job));
  const coverOptions: StoryCoverArtOptions = {};
  const bucket = options.storage?.bucket();
  if (bucket) coverOptions.bucket = bucket;
  if (options.now) coverOptions.now = options.now;
  if (options.coverGenerator) coverOptions.animatedGenerator = options.coverGenerator;

  const cover = await createStoryCoverArt(
    {
      storyId: storyRef.id,
      uid,
      title: metadata.title,
      synopsis: metadata.synopsis,
      mood: metadata.mood,
      ageRange: metadata.ageRange,
      preferredGenerator: "animated-svg"
    },
    coverOptions
  );

  const source = normalizeSource(job.track);
  const storyPayload: Omit<Story, "id"> = {
    uid,
    title: metadata.title,
    synopsis: metadata.synopsis,
    coverImageUrl: cover.imageUrl,
    coverStoragePath: cover.storagePath,
    tags: metadata.tags,
    mood: metadata.mood,
    ageRange: metadata.ageRange,
    status: "MODULARIZING",
    source,
    jobId: options.jobId,
    finalNmd,
    estimatedDurationSec: estimateDurationSeconds(finalNmd),
    moduleCount: 0,
    progress: null,
    lastPlayedAt: null,
    createdAt: FieldValue.serverTimestamp() as unknown as Story["createdAt"],
    updatedAt: FieldValue.serverTimestamp() as unknown as Story["updatedAt"]
  };

  return await options.firestore.runTransaction(async (transaction) => {
    const latestJob = await transaction.get(jobRef);
    const latestData = latestJob.data() as GenerationJobData | undefined;
    const existingStoryId = latestData?.storyId;
    if (typeof existingStoryId === "string" && existingStoryId.trim()) {
      return { storyId: existingStoryId, created: false, reason: "already-linked" };
    }

    transaction.set(storyRef, storyPayload);
    transaction.set(
      jobRef,
      {
        storyId: storyRef.id,
        storyCreatedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );

    const sessionId = typeof latestData?.sessionId === "string" ? latestData.sessionId : undefined;
    if (sessionId) {
      transaction.set(
        options.firestore.collection("sessions").doc(sessionId),
        {
          status: "COMPLETED",
          storyId: storyRef.id,
          updatedAt: FieldValue.serverTimestamp(),
          lastMessageAt: FieldValue.serverTimestamp()
        },
        { merge: true }
      );
    }

    return { storyId: storyRef.id, created: true };
  });
}

function resolveFinalNmd(job: GenerationJobData): string {
  for (const value of [job.finalNmd, job.enrichedNmd, job.nmd]) {
    if (typeof value === "string" && value.trim()) return value;
  }
  return "";
}

function normalizeSource(track: unknown): StorySource {
  return track === "import" ? "import" : "create";
}

function fallbackTitleFromJob(job: GenerationJobData): string {
  const preferences = isRecord(job.preferences) ? job.preferences : {};
  if (typeof preferences["title"] === "string" && preferences["title"].trim()) {
    return preferences["title"];
  }
  if (typeof job.fileName === "string" && job.fileName.trim()) {
    return job.fileName.replace(/\.[^.]+$/u, "");
  }
  return "Untitled Story";
}

function estimateDurationSeconds(nmd: string): number {
  const wordCount = nmd
    .replace(/^---\n[\s\S]*?\n---/u, "")
    .replace(/\[[a-z][a-z-]*(?::[^\]]+)?\]/giu, "")
    .split(/\s+/u)
    .filter(Boolean).length;
  return Math.max(30, Math.ceil((wordCount / 150) * 60));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
