import { getFirestore } from "firebase-admin/firestore";
import { onCall } from "firebase-functions/v2/https";
import { requireSignedInUid } from "./auth.js";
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
    const uid = requireSignedInUid(request.auth, "Sign in to finalize.");
    return requestGenerationPreviewForUser({
      firestore: getFirestore(),
      jobId: request.data.jobId,
      uid
    });
  }
);
