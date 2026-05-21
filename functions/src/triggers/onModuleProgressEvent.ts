import { getFirestore } from "firebase-admin/firestore";
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import {
  createFirestoreJourneyCardStore,
  renderPlaybackWindow
} from "../orchestrators/journeyCardPipeline.js";

export const onModuleProgressEvent = onDocumentCreated(
  {
    document: "stories/{storyId}/progressEvents/{eventId}",
    timeoutSeconds: 300,
    memory: "512MiB"
  },
  async (event) => {
    const data = event.data?.data();
    const currentModuleOrder = extractCurrentModuleOrder(data);
    if (currentModuleOrder === null) return;

    await renderPlaybackWindow({
      storyId: event.params.storyId,
      currentModuleOrder,
      store: createFirestoreJourneyCardStore(getFirestore())
    });
  }
);

export function extractCurrentModuleOrder(data: Record<string, unknown> | undefined): number | null {
  if (!data) return null;
  for (const key of ["currentModuleOrder", "moduleOrder", "order"]) {
    const value = data[key];
    if (typeof value === "number" && Number.isInteger(value) && value > 0) return value;
  }
  return null;
}
