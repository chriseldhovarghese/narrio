import { FieldValue, type Firestore } from "firebase-admin/firestore";
import type { GenerationJobStatus, PipelineStatusEvent } from "@narrio/relay/pipeline";
import type { ImportJobRecord, JobStore } from "./runImportJob.js";

export interface FirestoreJobStoreOptions {
  firestore: Firestore;
  collection?: string;
}

export function createFirestoreJobStore(options: FirestoreJobStoreOptions): JobStore {
  const collectionName = options.collection ?? "generationJobs";

  return {
    async getJob(jobId) {
      const snapshot = await options.firestore.collection(collectionName).doc(jobId).get();
      if (!snapshot.exists) return null;
      const data = snapshot.data() ?? {};
      return normalizeJob(jobId, data);
    },

    async updateJobStatus(jobId, update) {
      const ref = options.firestore.collection(collectionName).doc(jobId);
      await options.firestore.runTransaction(async (transaction) => {
        if (update.previousStatus) {
          const snapshot = await transaction.get(ref);
          const status = snapshot.data()?.["status"];
          if (status !== update.previousStatus) {
            throw new Error(
              `Job ${jobId} expected status ${update.previousStatus}, found ${status ?? "<missing>"}.`
            );
          }
        }

        const payload: Record<string, unknown> = {
          status: update.status,
          updatedAt: FieldValue.serverTimestamp()
        };
        if (update.message) payload["statusMessage"] = update.message;
        if (update.outputs) payload["outputs"] = update.outputs;
        if (update.finalNmd) payload["finalNmd"] = update.finalNmd;
        if (update.finalNmdPreview) payload["finalNmdPreview"] = update.finalNmdPreview;
        if (update.ssml) payload["ssml"] = update.ssml;
        if (update.contentHash) payload["contentHash"] = update.contentHash;
        if (update.contentVersion) payload["contentVersion"] = update.contentVersion;
        if (update.contentCharCount !== undefined) payload["contentCharCount"] = update.contentCharCount;
        if (update.contentWordCount !== undefined) payload["contentWordCount"] = update.contentWordCount;
        if (update.ssmlCharCount !== undefined) payload["ssmlCharCount"] = update.ssmlCharCount;
        if (update.chunkCount !== undefined) payload["chunkCount"] = update.chunkCount;
        if (update.error) payload["error"] = update.error;
        if (update.status === "DONE") payload["completedAt"] = FieldValue.serverTimestamp();
        if (update.status === "EXTRACTING") payload["startedAt"] = FieldValue.serverTimestamp();

        transaction.set(ref, payload, { merge: true });
      });
    },

    async recordEvent(jobId, event) {
      await options.firestore
        .collection(collectionName)
        .doc(jobId)
        .collection("events")
        .add({
          status: event.status,
          message: event.message,
          createdAt: FieldValue.serverTimestamp(),
          recordedAt: event.createdAt
        });
    }
  };
}

function normalizeJob(jobId: string, data: Record<string, unknown>): ImportJobRecord {
  const source = (data["source"] as ImportJobRecord["source"]) ?? {
    kind: "pdf",
    bucket: "",
    storagePath: "",
    contentType: "application/pdf"
  };
  const preferences = data["preferences"] as ImportJobRecord["preferences"] | undefined;
  return {
    id: jobId,
    uid: String(data["uid"] ?? ""),
    track: "import",
    status: (data["status"] as GenerationJobStatus) ?? "PENDING",
    fileName: String(data["fileName"] ?? "import.pdf"),
    source,
    ...(preferences ? { preferences } : {})
  };
}

export type { PipelineStatusEvent };
