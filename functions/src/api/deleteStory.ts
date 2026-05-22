import { FieldPath, getFirestore, type CollectionReference } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";

export interface DeleteStoryRequest {
  storyId: string;
}

export interface DeleteStoryResponse {
  ok: boolean;
  deletedDocuments: number;
}

export const deleteStory = onCall<DeleteStoryRequest, Promise<DeleteStoryResponse>>(async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError("unauthenticated", "Sign in to delete a story.");
  }

  const storyId = request.data?.storyId?.trim();
  if (!storyId) {
    throw new HttpsError("invalid-argument", "storyId is required.");
  }
  if (/[\\/]/u.test(storyId)) {
    throw new HttpsError("invalid-argument", "storyId must not contain path separators.");
  }

  const firestore = getFirestore();
  const storyRef = firestore.collection("stories").doc(storyId);
  const snapshot = await storyRef.get();
  if (!snapshot.exists) {
    return { ok: true, deletedDocuments: 0 };
  }
  if (snapshot.data()?.["uid"] !== request.auth.uid) {
    throw new HttpsError("permission-denied", "You can only delete your own stories.");
  }

  let deletedDocuments = 0;
  deletedDocuments += await deleteCollection(storyRef.collection("modules"));
  deletedDocuments += await deleteCollection(storyRef.collection("progressEvents"));
  await storyRef.delete();

  return {
    ok: true,
    deletedDocuments: deletedDocuments + 1
  };
});

async function deleteCollection(collectionRef: CollectionReference, batchSize = 250): Promise<number> {
  const firestore = collectionRef.firestore;
  let deleted = 0;

  while (true) {
    const snapshot = await collectionRef
      .orderBy(FieldPath.documentId())
      .limit(batchSize)
      .get();
    if (snapshot.empty) return deleted;

    const batch = firestore.batch();
    for (const doc of snapshot.docs) {
      batch.delete(doc.ref);
    }
    await batch.commit();
    deleted += snapshot.size;
  }
}
