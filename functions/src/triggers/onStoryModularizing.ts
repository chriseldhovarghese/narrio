import { getFirestore } from "firebase-admin/firestore";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import {
  createFirestoreJourneyCardStore,
  runJourneyCardPipeline
} from "../orchestrators/journeyCardPipeline.js";

export const onStoryModularizing = onDocumentWritten(
  {
    document: "stories/{storyId}",
    timeoutSeconds: 540,
    memory: "1GiB"
  },
  async (event) => {
    const after = event.data?.after?.data();
    const before = event.data?.before?.data();
    const change: { before?: Record<string, unknown>; after?: Record<string, unknown> } = {};
    if (before) change.before = before;
    if (after) change.after = after;
    if (!shouldRunJourneyCardPipeline(change)) return;

    await runJourneyCardPipeline({
      storyId: event.params.storyId,
      store: createFirestoreJourneyCardStore(getFirestore())
    });
  }
);

export function shouldRunJourneyCardPipeline(input: {
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
}): boolean {
  const after = input.after;
  if (!after) return false;
  if (after["status"] !== "MODULARIZING") return false;

  const before = input.before;
  if (!before) return true;
  return before["status"] !== "MODULARIZING";
}
