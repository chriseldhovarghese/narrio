import { ref, uploadBytes } from "firebase/storage";
import { ensureAnonymousUser, getFirebase } from "./firebase.js";
import { createGenerationJob } from "./generationApi.js";

export interface UploadImportResult {
  fileName: string;
  storagePath: string;
  jobId: string;
  kind: "pdf" | "epub" | "txt";
}

export async function uploadImportFile(file: File): Promise<UploadImportResult> {
  const user = await ensureAnonymousUser();
  const { storage } = getFirebase();
  const fileName = sanitizeFileName(file.name || "import");
  const kind = inferImportKind(file);
  if (kind === "epub") {
    throw new Error("EPUB import is not supported yet. Upload a PDF or plain text file.");
  }
  const contentType = file.type || contentTypeForKind(kind);
  const storagePath = `users/${user.uid}/imports/${Date.now()}-${fileName}`;
  const objectRef = ref(storage, storagePath);

  await uploadBytes(objectRef, file, {
    contentType,
    customMetadata: {
      uid: user.uid,
      source: "narrio-web"
    }
  });

  const job = await createGenerationJob({
    track: "import",
    source: {
      kind,
      bucket: storage.app.options.storageBucket ?? "",
      storagePath,
      contentType
    },
    fileName
  });

  return {
    fileName,
    storagePath,
    jobId: job.jobId,
    kind
  };
}

export const uploadImportPdf = uploadImportFile;

function inferImportKind(file: File): "pdf" | "epub" | "txt" {
  const name = file.name.toLowerCase();
  if (file.type === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (file.type === "application/epub+zip" || name.endsWith(".epub")) return "epub";
  return "txt";
}

function contentTypeForKind(kind: "pdf" | "epub" | "txt"): string {
  if (kind === "pdf") return "application/pdf";
  if (kind === "epub") return "application/epub+zip";
  return "text/plain; charset=utf-8";
}

function sanitizeFileName(fileName: string): string {
  return fileName
    .trim()
    .replace(/[^A-Za-z0-9._-]+/gu, "-")
    .replace(/-+/gu, "-")
    .replace(/^-|-$/gu, "")
    .slice(0, 96) || "import.pdf";
}
