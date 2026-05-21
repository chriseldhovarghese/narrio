import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { runTrackAGenerate, type ChatMessage, type TrackAGenerateJob } from "@narrio/relay/pipeline";
import type { NmdMood } from "@narrio/shared";

export interface FinalizeGenerationJobRequest {
  jobId: string;
}

export interface FinalizeGenerationJobResult {
  status: "DONE" | "NEEDS_REVIEW";
  nmd: string;
  ssml: string;
  rerunCount: number;
}

export const finalizeGenerationJob = onCall<FinalizeGenerationJobRequest>(
  { timeoutSeconds: 300, memory: "1GiB" },
  async (request) => {
    if (!request.auth?.uid) {
      throw new HttpsError("unauthenticated", "Sign in to finalize.");
    }
    if (!request.data.jobId) throw new HttpsError("invalid-argument", "jobId is required.");

    const firestore = getFirestore();
    const jobRef = firestore.collection("generationJobs").doc(request.data.jobId);
    const jobSnap = await jobRef.get();
    const job = jobSnap.data();
    if (!jobSnap.exists || !job) throw new HttpsError("not-found", `Job ${request.data.jobId} not found.`);
    if (job["uid"] !== request.auth.uid) throw new HttpsError("permission-denied", "You do not own this job.");
    if (job["track"] !== "generate")
      throw new HttpsError("failed-precondition", "Finalize is only for generate jobs.");

    const draftDocument = String(job["draftDocument"] ?? "");
    if (!draftDocument.trim())
      throw new HttpsError("failed-precondition", "Cannot finalize an empty draft.");

    const messagesSnap = await jobRef.collection("messages").orderBy("createdAt", "asc").limit(200).get();
    const history: ChatMessage[] = messagesSnap.docs.map((doc) => {
      const data = doc.data();
      return {
        role: (data["role"] as ChatMessage["role"]) ?? "user",
        content: String(data["content"] ?? "")
      };
    });

    await jobRef.set(
      { status: "STRUCTURING", updatedAt: FieldValue.serverTimestamp() },
      { merge: true }
    );

    const preferences = (job["preferences"] ?? {}) as Record<string, unknown>;
    const trackJob: TrackAGenerateJob = {
      id: request.data.jobId,
      uid: request.auth.uid,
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

      await jobRef.set(
        {
          status: result.needsReview ? "NEEDS_REVIEW" : "DONE",
          structuredNmd: result.structuredNmd,
          enrichedNmd: result.enrichedNmd,
          rerunCount: result.rerunCount,
          updatedAt: FieldValue.serverTimestamp(),
          ...(result.needsReview ? {} : { completedAt: FieldValue.serverTimestamp() })
        },
        { merge: true }
      );

      return {
        status: result.needsReview ? "NEEDS_REVIEW" : "DONE",
        nmd: result.enrichedNmd,
        ssml: result.compiled.ssml,
        rerunCount: result.rerunCount
      };
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught);
      await jobRef.set(
        {
          status: "FAILED",
          error: { phase: "STRUCTURING", message, recoverable: true },
          updatedAt: FieldValue.serverTimestamp()
        },
        { merge: true }
      );
      throw new HttpsError("internal", message);
    }
  }
);
