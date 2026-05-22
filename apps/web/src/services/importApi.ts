import { ref, uploadBytes } from "firebase/storage";
import { ensureAnonymousUser, getFirebase } from "./firebase.js";

export interface UploadImportResult {
  fileName: string;
  storagePath: string;
}

export async function uploadImportPdf(file: File): Promise<UploadImportResult> {
  if (!isPdf(file)) {
    throw new Error("Only PDF import is wired in this build.");
  }

  const user = await ensureAnonymousUser();
  const { storage } = getFirebase();
  const fileName = sanitizeFileName(file.name || "import.pdf");
  const storagePath = `users/${user.uid}/imports/${Date.now()}-${fileName}`;
  const objectRef = ref(storage, storagePath);

  await uploadBytes(objectRef, file, {
    contentType: file.type || "application/pdf",
    customMetadata: {
      uid: user.uid,
      source: "narrio-web"
    }
  });

  return {
    fileName,
    storagePath
  };
}

function isPdf(file: File): boolean {
  return file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
}

function sanitizeFileName(fileName: string): string {
  return fileName
    .trim()
    .replace(/[^A-Za-z0-9._-]+/gu, "-")
    .replace(/-+/gu, "-")
    .replace(/^-|-$/gu, "")
    .slice(0, 96) || "import.pdf";
}
