import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { onObjectFinalized } from "firebase-functions/v2/storage";

export const onStoryUpload = onObjectFinalized({ bucket: process.env.FIREBASE_STORAGE_BUCKET ?? "narrio-2c4c3.firebasestorage.app" }, async (event) => {
  const object = event.data;
  const name = object.name ?? "";
  const contentType = object.contentType ?? "";
  if (object.metadata?.["source"] === "narrio-web") {
    return;
  }

  if (!isPdfUpload(name, contentType)) {
    return;
  }

  const uid = extractUidFromPath(name);
  if (!uid) {
    return;
  }

  await getFirestore().collection("generationJobs").add({
    uid,
    track: "import",
    status: "PENDING",
    source: {
      kind: "pdf",
      bucket: object.bucket,
      storagePath: name,
      contentType
    },
    fileName: filenameFromPath(name),
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  });
});

export function isPdfUpload(path: string, contentType: string): boolean {
  return contentType === "application/pdf" || path.toLowerCase().endsWith(".pdf");
}

export function extractUidFromPath(path: string): string | null {
  const parts = path.split("/").filter(Boolean);
  return parts[0] === "users" && parts[1] ? parts[1] : null;
}

function filenameFromPath(path: string): string {
  return path.split("/").filter(Boolean).at(-1) ?? "import.pdf";
}
