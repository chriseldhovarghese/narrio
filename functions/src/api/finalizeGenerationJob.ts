import { getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import {
  requestGenerationPreviewForUser,
  type GenerationJobRequest,
  type PrepareGenerationPreviewResult
} from "./generationPreview.js";

/**
 * Backwards-compatible callable. It now prepares the reviewable final preview
 * and deliberately does not publish to the Library.
 */
export const finalizeGenerationJob = onCall<GenerationJobRequest, Promise<PrepareGenerationPreviewResult>>(
  { timeoutSeconds: 60, memory: "512MiB" },
  async (request) => {
    if (!request.auth?.uid) {
      throw new HttpsError("unauthenticated", "Sign in to finalize.");
    }
    return requestGenerationPreviewForUser({
      firestore: getFirestore(),
      jobId: request.data.jobId,
      uid: request.auth.uid
    });
  }
);
