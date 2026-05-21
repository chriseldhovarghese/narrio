import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";

export interface CreateGenerationJobRequest {
  track: "generate" | "import";
  preferences?: {
    title?: string;
    ageRange?: string;
    targetWordCount?: number;
    mood?: string;
    defaultVoice?: string;
    defaultPace?: number;
  };
  source?: {
    kind: "pdf" | "epub" | "txt";
    bucket: string;
    storagePath: string;
    contentType: string;
  };
  fileName?: string;
  initialMessage?: string;
}

export const createGenerationJob = onCall<CreateGenerationJobRequest>(async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError("unauthenticated", "Sign in to create a generation job.");
  }

  const uid = request.auth.uid;
  const data = request.data;

  if (data.track !== "generate" && data.track !== "import") {
    throw new HttpsError("invalid-argument", "track must be 'generate' or 'import'.");
  }

  if (data.track === "import" && !data.source) {
    throw new HttpsError("invalid-argument", "Import jobs require a source.");
  }

  const firestore = getFirestore();
  const docRef = firestore.collection("generationJobs").doc();

  const baseJob: Record<string, unknown> = {
    uid,
    track: data.track,
    status: "PENDING",
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  };

  if (data.preferences) baseJob["preferences"] = data.preferences;
  if (data.fileName) baseJob["fileName"] = data.fileName;
  if (data.source) baseJob["source"] = data.source;
  if (data.track === "generate") baseJob["draftDocument"] = "";

  await docRef.set(baseJob);

  if (data.track === "generate" && data.initialMessage) {
    await docRef.collection("messages").add({
      role: "user",
      content: data.initialMessage,
      createdAt: FieldValue.serverTimestamp()
    });
  }

  return {
    jobId: docRef.id,
    status: "PENDING"
  };
});
