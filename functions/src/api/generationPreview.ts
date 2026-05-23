import { FieldValue, getFirestore, type Firestore } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import {
  compileNmd,
  type NmdMood
} from "@narrio/shared";
import {
  runTrackAGenerate,
  type ChatMessage,
  type TrackAGenerateJob
} from "@narrio/relay/pipeline";

export interface GenerationJobRequest {
  jobId: string;
}

export interface PrepareGenerationPreviewResult {
  status: "PREVIEWING" | "PREVIEW_READY" | "NEEDS_REVIEW";
  nmd?: string;
  ssml?: string;
  rerunCount?: number;
}

export interface PublishGenerationJobResult {
  status: "DONE";
}

export interface UpdateGenerationPreviewRequest {
  jobId: string;
  nmd: string;
}

export interface UpdateGenerationPreviewResult {
  status: "PREVIEW_READY";
  nmd: string;
  ssml: string;
}

export const prepareGenerationPreview = onCall<GenerationJobRequest>(
  { timeoutSeconds: 60, memory: "512MiB" },
  async (request) => {
    const uid = requireUid(request.auth?.uid, "Sign in to prepare a preview.");
    return requestGenerationPreviewForUser({
      firestore: getFirestore(),
      jobId: request.data.jobId,
      uid
    });
  }
);

export const updateGenerationPreview = onCall<UpdateGenerationPreviewRequest>(
  { timeoutSeconds: 60, memory: "512MiB" },
  async (request) => {
    const uid = requireUid(request.auth?.uid, "Sign in to update a preview.");
    const nmd = request.data.nmd?.trim();
    if (!nmd) throw new HttpsError("invalid-argument", "nmd is required.");

    const firestore = getFirestore();
    const jobRef = firestore.collection("generationJobs").doc(requireJobId(request.data.jobId));
    const jobSnap = await jobRef.get();
    const job = jobSnap.data();
    assertOwnedGenerateJob(jobSnap.exists, job, uid);
    assertJobCanUpdatePreview(job);

    const compiled = compilePreviewNmd(nmd);
    await jobRef.set(
      {
        status: "PREVIEW_READY",
        enrichedNmd: nmd,
        previewSsml: compiled.ssml,
        previewEditedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );

    return {
      status: "PREVIEW_READY",
      nmd,
      ssml: compiled.ssml
    };
  }
);

export const publishGenerationJob = onCall<GenerationJobRequest>(
  { timeoutSeconds: 60, memory: "512MiB" },
  async (request) => {
    const uid = requireUid(request.auth?.uid, "Sign in to publish.");
    return publishGenerationJobForUser({
      firestore: getFirestore(),
      jobId: request.data.jobId,
      uid
    });
  }
);

export async function prepareGenerationPreviewForUser(options: {
  firestore: Firestore;
  jobId: string;
  uid: string;
}): Promise<PrepareGenerationPreviewResult> {
  const jobId = requireJobId(options.jobId);
  const jobRef = options.firestore.collection("generationJobs").doc(jobId);
  const jobSnap = await jobRef.get();
  const job = jobSnap.data();
  assertOwnedGenerateJob(jobSnap.exists, job, options.uid);

  const draftDocument = String(job?.["draftDocument"] ?? "");
  if (!draftDocument.trim()) {
    throw new HttpsError("failed-precondition", "Cannot prepare an empty draft.");
  }

  if (typeof job?.["storyId"] === "string" && job["storyId"].trim()) {
    throw new HttpsError("failed-precondition", "This job is already in the library.");
  }

  const messagesSnap = await jobRef.collection("messages").orderBy("createdAt", "asc").limit(200).get();
  const history: ChatMessage[] = messagesSnap.docs.map((doc) => {
    const data = doc.data();
    return {
      role: (data["role"] as ChatMessage["role"]) ?? "user",
      content: String(data["content"] ?? "")
    };
  });

  await jobRef.set(
    { status: "PREVIEWING", updatedAt: FieldValue.serverTimestamp() },
    { merge: true }
  );

  const preferences = (job?.["preferences"] ?? {}) as Record<string, unknown>;
  const trackJob: TrackAGenerateJob = {
    id: jobId,
    uid: options.uid,
    track: "generate",
    status: "STRUCTURING",
    ageRange: typeof preferences["ageRange"] === "string" ? (preferences["ageRange"] as string) : "5-9",
    defaultVoice:
      typeof preferences["defaultVoice"] === "string"
        ? (preferences["defaultVoice"] as string)
        : "narrator-warm",
    defaultPace: typeof preferences["defaultPace"] === "number" ? (preferences["defaultPace"] as number) : 1.0,
    defaultMood:
      typeof preferences["defaultMood"] === "string"
        ? (preferences["defaultMood"] as NmdMood)
        : ("cozy" as NmdMood),
    ...(typeof preferences["title"] === "string" ? { title: preferences["title"] as string } : {}),
    ...(typeof preferences["author"] === "string" ? { author: preferences["author"] as string } : {}),
    ...(typeof preferences["defaultSoundscape"] === "string"
      ? { defaultSoundscape: preferences["defaultSoundscape"] as string }
      : {})
  };

  const rawNarrative = [
    draftDocument,
    "",
    "--- Chat highlights ---",
    ...history.map((message) => `${message.role}: ${message.content}`)
  ].join("\n");

  try {
    const result = await runTrackAGenerate({
      job: trackJob,
      rawNarrative,
      ...(typeof preferences["targetWordCount"] === "number"
        ? { targetWordCount: preferences["targetWordCount"] as number }
        : {}),
      ...(typeof preferences["mood"] === "string" ? { mood: preferences["mood"] as string } : {})
    });

    for (const event of result.events) {
      await jobRef.collection("events").add({
        status: event.status,
        message: event.message,
        createdAt: FieldValue.serverTimestamp(),
        recordedAt: event.createdAt
      });
    }

    const status = result.needsReview ? "NEEDS_REVIEW" : "PREVIEW_READY";
    await jobRef.set(
      {
        status,
        structuredNmd: result.structuredNmd,
        enrichedNmd: result.enrichedNmd,
        previewSsml: result.compiled.ssml,
        rerunCount: result.rerunCount,
        previewPreparedAt: FieldValue.serverTimestamp(),
        activity: FieldValue.delete(),
        error: FieldValue.delete(),
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );

    return {
      status,
      nmd: result.enrichedNmd,
      ssml: result.compiled.ssml,
      rerunCount: result.rerunCount
    };
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : String(caught);
    logger.error("Generation preview failed.", {
      jobId,
      phase: "PREVIEWING",
      message
    });
    await jobRef.set(
      {
        status: "FAILED",
        error: { phase: "PREVIEWING", message, recoverable: true },
        activity: FieldValue.delete(),
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );
    throw new HttpsError("internal", message);
  }
}

export async function requestGenerationPreviewForUser(options: {
  firestore: Firestore;
  jobId: string;
  uid: string;
}): Promise<PrepareGenerationPreviewResult> {
  const jobId = requireJobId(options.jobId);
  const jobRef = options.firestore.collection("generationJobs").doc(jobId);
  const jobSnap = await jobRef.get();
  const job = jobSnap.data();
  assertOwnedGenerateJob(jobSnap.exists, job, options.uid);

  const draftDocument = String(job["draftDocument"] ?? "");
  if (!draftDocument.trim()) {
    throw new HttpsError("failed-precondition", "Cannot prepare an empty draft.");
  }
  if (typeof job["storyId"] === "string" && job["storyId"].trim()) {
    throw new HttpsError("failed-precondition", "This job is already in the library.");
  }
  const status = String(job["status"] ?? "");
  if (status === "PREVIEWING" || status === "STRUCTURING" || status === "VALIDATING" || status === "ENRICHING" || status === "COMPILING") {
    return { status: "PREVIEWING" };
  }
  if (status === "PREVIEW_READY") {
    return {
      status: "PREVIEW_READY",
      nmd: String(job["enrichedNmd"] ?? ""),
      ssml: String(job["previewSsml"] ?? ""),
      rerunCount: typeof job["rerunCount"] === "number" ? job["rerunCount"] : 0
    };
  }

  await jobRef.set(
    {
      status: "PREVIEWING",
      activity: "PREVIEWING",
      previewRequestedAt: FieldValue.serverTimestamp(),
      error: FieldValue.delete(),
      updatedAt: FieldValue.serverTimestamp()
    },
    { merge: true }
  );

  return { status: "PREVIEWING" };
}

export async function publishGenerationJobForUser(options: {
  firestore: Firestore;
  jobId: string;
  uid: string;
}): Promise<PublishGenerationJobResult> {
  const jobId = requireJobId(options.jobId);
  const jobRef = options.firestore.collection("generationJobs").doc(jobId);
  const jobSnap = await jobRef.get();
  const job = jobSnap.data();
  assertOwnedGenerateJob(jobSnap.exists, job, options.uid);

  if (typeof job?.["storyId"] === "string" && job["storyId"].trim()) {
    return { status: "DONE" };
  }

  if (String(job?.["status"] ?? "") !== "PREVIEW_READY") {
    throw new HttpsError("failed-precondition", "Prepare and review the final preview before sending it to the library.");
  }

  const nmd = String(job?.["enrichedNmd"] ?? "");
  if (!nmd.trim()) {
    throw new HttpsError("failed-precondition", "The preview is empty.");
  }

  await jobRef.set(
    {
      status: "DONE",
      completedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    },
    { merge: true }
  );

  return { status: "DONE" };
}

function requireUid(uid: string | undefined, message: string): string {
  if (!uid) throw new HttpsError("unauthenticated", message);
  return uid;
}

function requireJobId(value: string | undefined): string {
  const jobId = value?.trim();
  if (!jobId) throw new HttpsError("invalid-argument", "jobId is required.");
  if (/[\\/]/u.test(jobId)) throw new HttpsError("invalid-argument", "jobId must not contain path separators.");
  return jobId;
}

function assertOwnedGenerateJob(
  exists: boolean,
  job: Record<string, unknown> | undefined,
  uid: string
): asserts job is Record<string, unknown> {
  if (!exists || !job) throw new HttpsError("not-found", "Job not found.");
  if (job["uid"] !== uid) throw new HttpsError("permission-denied", "You do not own this job.");
  if (job["track"] !== "generate") {
    throw new HttpsError("failed-precondition", "This action is only valid on generated stories.");
  }
}

function assertJobCanUpdatePreview(job: Record<string, unknown>): void {
  if (typeof job["storyId"] === "string" && job["storyId"].trim()) {
    throw new HttpsError("failed-precondition", "This job is already in the library.");
  }
  const status = String(job["status"] ?? "");
  if (status === "DONE" || status === "FINALIZED" || status === "PUBLISHING") {
    throw new HttpsError("failed-precondition", "Published jobs cannot be edited from the preview.");
  }
}

function compilePreviewNmd(nmd: string): ReturnType<typeof compileNmd> {
  try {
    return compileNmd(nmd);
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : String(caught);
    throw new HttpsError("invalid-argument", `The preview script is not valid Narrio Markdown: ${message}`);
  }
}
