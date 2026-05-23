import { getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import {
  createFirestoreJourneyCardStore,
  runJourneyCardPipeline
} from "../orchestrators/journeyCardPipeline.js";
import { requireSignedInUid } from "./auth.js";

export interface RetryStoryRenderingRequest {
  storyId: string;
}

export interface RetryStoryRenderingResponse {
  storyId: string;
  status: "SKIPPED" | "MODULARIZED" | "READY";
  moduleCount: number;
  renderedCount: number;
}

/**
 * Re-run the Journey/Card pipeline against an existing story so STALE/FAILED
 * modules get another shot at rendering. Used after transient TTS provider
 * failures (e.g. ElevenLabs 429 concurrent_limit_exceeded).
 *
 * - Auth + ownership gated against `stories/{storyId}.uid`.
 * - Uses `forceRender: true` so it works even if story.status is already READY.
 * - Sequential render inside the pipeline keeps us under provider concurrency.
 *
 * No status flip is required because the orchestrator's `shouldRender`
 * already includes STALE.
 */
export const retryStoryRendering = onCall<
  RetryStoryRenderingRequest,
  Promise<RetryStoryRenderingResponse>
>(
  { memory: "1GiB", timeoutSeconds: 540 },
  async (request) => {
    const uid = requireSignedInUid(request.auth, "Sign in to retry story rendering.");
    const { storyId } = request.data ?? ({} as RetryStoryRenderingRequest);
    if (!storyId || typeof storyId !== "string") {
      throw new HttpsError("invalid-argument", "storyId is required.");
    }

    const firestore = getFirestore();
    const docRef = firestore.collection("stories").doc(storyId);
    const snap = await docRef.get();
    if (!snap.exists) {
      throw new HttpsError("not-found", "Story not found.");
    }
    const data = snap.data();
    if (!data || data["uid"] !== uid) {
      throw new HttpsError("permission-denied", "Not your story.");
    }

    const result = await runJourneyCardPipeline({
      storyId,
      store: createFirestoreJourneyCardStore(firestore),
      forceRender: true
    });

    return result;
  }
);
