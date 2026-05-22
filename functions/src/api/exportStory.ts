import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { exportNmdToMarkdown, exportNmdToPdf } from "@narrio/relay/pipeline";

export interface ExportStoryRequest {
  jobId: string;
  format: "md" | "pdf";
}

export interface ExportStoryResponse {
  url: string;
  storagePath: string;
  mimeType: string;
  sizeBytes: number;
  fileName: string;
}

/**
 * Convert a finalized generationJob's NMD into a downloadable Markdown or PDF
 * file. The file is uploaded to Storage at exports/{uid}/{jobId}.{ext} and
 * returned as a signed URL valid for 7 days.
 */
export const exportStory = onCall<ExportStoryRequest, Promise<ExportStoryResponse>>(
  { memory: "512MiB", timeoutSeconds: 60 },
  async (request) => {
    if (!request.auth?.uid) {
      throw new HttpsError("unauthenticated", "Sign in to export a story.");
    }
    const { jobId, format } = request.data ?? ({} as ExportStoryRequest);
    if (!jobId || typeof jobId !== "string") {
      throw new HttpsError("invalid-argument", "jobId is required.");
    }
    if (format !== "md" && format !== "pdf") {
      throw new HttpsError("invalid-argument", "format must be 'md' or 'pdf'.");
    }

    const firestore = getFirestore();
    const docRef = firestore.collection("generationJobs").doc(jobId);
    const snap = await docRef.get();
    if (!snap.exists) {
      throw new HttpsError("not-found", "Job not found.");
    }
    const data = snap.data() as Record<string, unknown> | undefined;
    if (!data) {
      throw new HttpsError("not-found", "Job document is empty.");
    }
    if (data["uid"] !== request.auth.uid) {
      throw new HttpsError("permission-denied", "Not your job.");
    }

    const nmd = await pickFinalNmd(data);
    if (!nmd) {
      throw new HttpsError("failed-precondition", "Job does not have a finalized NMD yet.");
    }

    let payload: Buffer;
    let mimeType: string;
    let extension: string;

    if (format === "md") {
      const { markdown } = exportNmdToMarkdown(nmd);
      payload = Buffer.from(markdown, "utf8");
      mimeType = "text/markdown; charset=utf-8";
      extension = "md";
    } else {
      const { pdf } = exportNmdToPdf(nmd);
      payload = pdf;
      mimeType = "application/pdf";
      extension = "pdf";
    }

    const fileName = `${jobId}.${extension}`;
    const storagePath = `exports/${request.auth.uid}/${fileName}`;

    const bucket = getStorage().bucket();
    const file = bucket.file(storagePath);
    await file.save(payload, {
      contentType: mimeType,
      resumable: false,
      metadata: {
        cacheControl: "private, max-age=0",
        metadata: { uid: request.auth.uid, jobId, format }
      }
    });

    const [signedUrl] = await file.getSignedUrl({
      action: "read",
      expires: Date.now() + 7 * 24 * 60 * 60 * 1000
    });

    return {
      url: signedUrl,
      storagePath,
      mimeType,
      sizeBytes: payload.byteLength,
      fileName
    };
  }
);

async function pickFinalNmd(data: Record<string, unknown>): Promise<string | null> {
  const candidates = [data["enrichedNmd"], data["finalNmd"], data["structuredNmd"], data["nmd"]];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim().length > 0) return c;
  }
  const outputs = isRecord(data["outputs"]) ? data["outputs"] : {};
  const nmdPath = typeof outputs["nmdPath"] === "string" ? outputs["nmdPath"].trim() : "";
  if (nmdPath) {
    const bucketName = typeof outputs["nmdBucket"] === "string" ? outputs["nmdBucket"].trim() : "";
    const bucket = bucketName ? getStorage().bucket(bucketName) : getStorage().bucket();
    const [buffer] = await bucket.file(nmdPath).download();
    return buffer.toString("utf8");
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
