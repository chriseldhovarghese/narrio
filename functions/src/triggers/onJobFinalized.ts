import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { createStoryFromJob } from "../factories/createStoryFromJob.js";

const FINALIZED_STATUSES = new Set(["DONE", "FINALIZED"]);

export const onJobFinalized = onDocumentWritten(
  {
    document: "generationJobs/{jobId}",
    timeoutSeconds: 120,
    memory: "512MiB"
  },
  async (event) => {
    const after = event.data?.after?.data();
    const before = event.data?.before?.data();
    const change: { before?: Record<string, unknown>; after?: Record<string, unknown> } = {};
    if (before) change.before = before;
    if (after) change.after = after;
    if (!shouldCreateStoryForJobChange(change)) return;

    await createStoryFromJob({
      firestore: getFirestore(),
      storage: getStorage(),
      jobId: event.params.jobId
    });
  }
);

export function shouldCreateStoryForJobChange(input: {
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
}): boolean {
  const after = input.after;
  if (!after) return false;
  if (!FINALIZED_STATUSES.has(String(after["status"] ?? ""))) return false;
  if (typeof after["storyId"] === "string" && after["storyId"].trim()) return false;

  const before = input.before;
  if (!before) return true;
  return !(
    FINALIZED_STATUSES.has(String(before["status"] ?? "")) &&
    typeof before["storyId"] === "string" &&
    before["storyId"].trim()
  );
}
