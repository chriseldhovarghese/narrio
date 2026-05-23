import { FieldPath, getFirestore, type CollectionReference } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { requireSignedInUid } from "./auth.js";

export interface DeleteStoryRequest {
  storyId: string;
}

export interface DeleteStoryResponse {
  ok: boolean;
  deletedDocuments: number;
}

export const deleteStory = onCall<DeleteStoryRequest, Promise<DeleteStoryResponse>>(async (request) => {
  const uid = requireSignedInUid(request.auth, "Sign in to delete a story.");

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
  if (snapshot.data()?.["uid"] !== uid) {
    throw new HttpsError("permission-denied", "You can only delete your own stories.");
  }
  const storyData = snapshot.data() ?? {};
  const moduleStoragePaths = await listModuleAudioPaths(storyRef.collection("modules"));
  const storyStoragePaths = [
    readString(storyData["coverStoragePath"]),
    readString(storyData["finalNmdPath"]),
    readString(storyData["finalNmdManifestPath"]),
    readString(storyData["ssmlPath"]),
    ...moduleStoragePaths
  ].filter((path): path is string => Boolean(path));

  let deletedDocuments = 0;
  deletedDocuments += await deleteCollection(storyRef.collection("modules"));
  deletedDocuments += await deleteCollection(storyRef.collection("progressEvents"));
  await storyRef.delete();
  await deleteStorageFiles(storyStoragePaths);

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

async function listModuleAudioPaths(collectionRef: CollectionReference): Promise<string[]> {
  const paths: string[] = [];
  const snapshot = await collectionRef.get();
  for (const doc of snapshot.docs) {
    const audio = doc.data()["audio"];
    if (typeof audio === "object" && audio !== null) {
      const storagePath = (audio as Record<string, unknown>)["storagePath"];
      if (typeof storagePath === "string" && storagePath.trim()) paths.push(storagePath.trim());
    }
  }
  return paths;
}

async function deleteStorageFiles(paths: readonly string[]): Promise<void> {
  if (paths.length === 0) return;
  const bucket = getStorage().bucket();
  await Promise.all(
    [...new Set(paths)].map(async (path) => {
      try {
        await bucket.file(path).delete({ ignoreNotFound: true });
      } catch (caught) {
        console.warn("Failed to delete story storage artifact.", {
          path,
          error: caught instanceof Error ? caught.message : String(caught)
        });
      }
    })
  );
}

function readString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
