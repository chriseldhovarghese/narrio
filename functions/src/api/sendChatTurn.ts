import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { createVertexGeminiClient, runChatTurn, type ChatMessage } from "@narrio/relay/pipeline";

export interface SendChatTurnRequest {
  jobId: string;
  message: string;
}

export const sendChatTurn = onCall<SendChatTurnRequest>(
  { timeoutSeconds: 120, memory: "512MiB" },
  async (request) => {
    if (!request.auth?.uid) {
      throw new HttpsError("unauthenticated", "Sign in to chat.");
    }
    if (!request.data.jobId) throw new HttpsError("invalid-argument", "jobId is required.");
    if (!request.data.message?.trim()) throw new HttpsError("invalid-argument", "message is required.");

    const firestore = getFirestore();
    const jobRef = firestore.collection("generationJobs").doc(request.data.jobId);
    const jobSnap = await jobRef.get();
    const job = jobSnap.data();

    if (!jobSnap.exists || !job) {
      throw new HttpsError("not-found", `Job ${request.data.jobId} not found.`);
    }
    if (job["uid"] !== request.auth.uid) {
      throw new HttpsError("permission-denied", "You do not own this job.");
    }
    if (job["track"] !== "generate") {
      throw new HttpsError("failed-precondition", "Chat turns are only valid on generate jobs.");
    }

    const historySnap = await jobRef
      .collection("messages")
      .orderBy("createdAt", "asc")
      .limit(100)
      .get();
    const history: ChatMessage[] = historySnap.docs.map((doc) => {
      const data = doc.data();
      return {
        role: (data["role"] as ChatMessage["role"]) ?? "user",
        content: String(data["content"] ?? "")
      };
    });

    await jobRef.collection("messages").add({
      role: "user",
      content: request.data.message,
      createdAt: FieldValue.serverTimestamp()
    });

    const llm = createVertexGeminiClient();
    const preferences = (job["preferences"] ?? undefined) as Parameters<typeof runChatTurn>[0]["preferences"];
    const result = await runChatTurn(
      {
        jobId: request.data.jobId,
        history,
        userMessage: request.data.message,
        draftDocument: String(job["draftDocument"] ?? ""),
        ...(preferences ? { preferences } : {})
      },
      { llm }
    );

    await jobRef.collection("messages").add({
      role: "assistant",
      content: result.assistantMessage.content,
      createdAt: FieldValue.serverTimestamp(),
      tokens: result.tokens ?? null
    });

    await jobRef.set(
      {
        draftDocument: result.updatedDocument,
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );

    const sessionId = typeof job["sessionId"] === "string" ? job["sessionId"].trim() : "";
    if (sessionId) {
      await firestore.collection("sessions").doc(sessionId).set(
        {
          status: "ACTIVE",
          updatedAt: FieldValue.serverTimestamp(),
          lastMessageAt: FieldValue.serverTimestamp()
        },
        { merge: true }
      );
    }

    return {
      reply: result.assistantMessage.content,
      document: result.updatedDocument
    };
  }
);
