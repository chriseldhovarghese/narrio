import { getFirestore } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import { onDocumentUpdated } from "firebase-functions/v2/firestore";
import { prepareGenerationPreviewForUser } from "../api/generationPreview.js";

export const onPreviewRequested = onDocumentUpdated(
  {
    document: "generationJobs/{jobId}",
    timeoutSeconds: 540,
    memory: "1GiB"
  },
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    const change: { before?: Record<string, unknown>; after?: Record<string, unknown> } = {};
    if (before) change.before = before;
    if (after) change.after = after;
    if (!shouldRunPreviewForJobChange(change)) return;

    const uid = String(after?.["uid"] ?? "").trim();
    if (!uid) {
      logger.error("Preview request missing uid.", { jobId: event.params.jobId });
      return;
    }

    try {
      await prepareGenerationPreviewForUser({
        firestore: getFirestore(),
        jobId: event.params.jobId,
        uid
      });
    } catch (caught) {
      logger.error("Preview trigger failed.", {
        jobId: event.params.jobId,
        message: caught instanceof Error ? caught.message : String(caught)
      });
    }
  }
);

export function shouldRunPreviewForJobChange(input: {
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
}): boolean {
  const after = input.after;
  if (!after) return false;
  if (after["track"] !== "generate") return false;
  if (String(after["status"] ?? "") !== "PREVIEWING") return false;
  if (typeof after["storyId"] === "string" && after["storyId"].trim()) return false;

  const before = input.before;
  if (!before) return true;
  return String(before["status"] ?? "") !== "PREVIEWING";
}
