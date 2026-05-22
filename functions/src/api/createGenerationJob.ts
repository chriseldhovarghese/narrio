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
  if (data.track === "import" && data.source?.kind === "epub") {
    throw new HttpsError("invalid-argument", "EPUB import is not supported yet. Upload a PDF or plain text file.");
  }
  if (data.track === "import" && data.source && data.source.kind !== "pdf" && data.source.kind !== "txt") {
    throw new HttpsError("invalid-argument", "Import source kind must be 'pdf' or 'txt'.");
  }

  const firestore = getFirestore();
  const docRef = firestore.collection("generationJobs").doc();
  const sessionRef = data.track === "generate" ? firestore.collection("sessions").doc() : null;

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
  if (data.track === "generate") {
    baseJob["draftDocument"] = "";
    if (data.initialMessage?.trim()) {
      baseJob["firstUserMessage"] = data.initialMessage.trim();
      baseJob["title"] = data.initialMessage.trim().replace(/\s+/gu, " ").slice(0, 72);
    }
    if (sessionRef) {
      baseJob["sessionId"] = sessionRef.id;
      baseJob["sessionToken"] = docRef.id;
    }
  }

  await docRef.set(baseJob);

  if (sessionRef) {
    await sessionRef.set({
      uid,
      jobId: docRef.id,
      token: docRef.id,
      status: "ACTIVE",
      ...(data.initialMessage?.trim()
        ? {
            firstUserMessage: data.initialMessage.trim(),
            title: data.initialMessage.trim().replace(/\s+/gu, " ").slice(0, 72)
          }
        : {}),
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      lastMessageAt: FieldValue.serverTimestamp()
    });
  }

  if (data.track === "generate" && data.initialMessage) {
    await docRef.collection("messages").add({
      role: "user",
      content: data.initialMessage,
      createdAt: FieldValue.serverTimestamp()
    });
  }

  return {
    jobId: docRef.id,
    status: "PENDING",
    ...(sessionRef ? { sessionId: sessionRef.id, sessionToken: docRef.id } : {})
  };
});
