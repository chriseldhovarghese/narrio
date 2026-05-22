import {
  FieldPath,
  FieldValue,
  getFirestore,
  type CollectionReference,
  type DocumentReference
} from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";

export interface DeleteGenerationSessionRequest {
  sessionId: string;
}

export interface DeleteGenerationSessionResponse {
  ok: boolean;
  deletedSession: boolean;
  deletedJob: boolean;
  deletedDocuments: number;
}

export const deleteGenerationSession = onCall<
  DeleteGenerationSessionRequest,
  Promise<DeleteGenerationSessionResponse>
>(async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError("unauthenticated", "Sign in to delete a session.");
  }

  const sessionId = request.data.sessionId?.trim();
  if (!sessionId) throw new HttpsError("invalid-argument", "sessionId is required.");
  if (/[\\/]/u.test(sessionId)) {
    throw new HttpsError("invalid-argument", "sessionId must not contain path separators.");
  }

  const firestore = getFirestore();
  const sessionRef = firestore.collection("sessions").doc(sessionId);
  const sessionSnap = await sessionRef.get();
  if (!sessionSnap.exists) {
    return { ok: true, deletedSession: false, deletedJob: false, deletedDocuments: 0 };
  }

  const session = sessionSnap.data() ?? {};
  if (session["uid"] !== request.auth.uid) {
    throw new HttpsError("permission-denied", "You can only delete your own sessions.");
  }

  const jobId = readString(session["jobId"]) ?? readString(session["token"]);
  let deletedDocuments = 0;
  let deletedJob = false;

  if (jobId) {
    const jobRef = firestore.collection("generationJobs").doc(jobId);
    const jobSnap = await jobRef.get();
    const job = jobSnap.data();
    if (jobSnap.exists && job) {
      if (job["uid"] !== request.auth.uid) {
        throw new HttpsError("permission-denied", "Linked job is not owned by this account.");
      }

      const storyId = readString(job["storyId"]) ?? readString(session["storyId"]);
      if (storyId) {
        await jobRef.set(
          {
            sessionId: FieldValue.delete(),
            sessionToken: FieldValue.delete(),
            updatedAt: FieldValue.serverTimestamp()
          },
          { merge: true }
        );
      } else {
        deletedDocuments += await deleteJobDocument(jobRef);
        deletedJob = true;
      }
    }
  }

  await sessionRef.delete();
  return {
    ok: true,
    deletedSession: true,
    deletedJob,
    deletedDocuments: deletedDocuments + 1
  };
});

async function deleteJobDocument(jobRef: DocumentReference): Promise<number> {
  let deleted = 0;
  deleted += await deleteCollection(jobRef.collection("messages"));
  deleted += await deleteCollection(jobRef.collection("events"));
  deleted += await deleteCollection(jobRef.collection("chunks"));
  await jobRef.delete();
  return deleted + 1;
}

async function deleteCollection(collectionRef: CollectionReference, batchSize = 250): Promise<number> {
  let deleted = 0;
  while (true) {
    const snapshot = await collectionRef
      .orderBy(FieldPath.documentId())
      .limit(batchSize)
      .get();
    if (snapshot.empty) return deleted;

    const batch = collectionRef.firestore.batch();
    for (const doc of snapshot.docs) {
      batch.delete(doc.ref);
    }
    await batch.commit();
    deleted += snapshot.size;
  }
}

function readString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
