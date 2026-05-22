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
    const webContext = await searchWebForChatTurn(request.data.message);
    const result = await runChatTurn(
      {
        jobId: request.data.jobId,
        history,
        userMessage: request.data.message,
        draftDocument: String(job["draftDocument"] ?? ""),
        ...(webContext ? { webContext } : {}),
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

    const titlePatch = sessionTitlePatch(job, request.data.message);
    await jobRef.set(
      {
        draftDocument: result.updatedDocument,
        ...titlePatch,
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );

    const sessionId = typeof job["sessionId"] === "string" ? job["sessionId"].trim() : "";
    if (sessionId) {
      await firestore.collection("sessions").doc(sessionId).set(
        {
          status: "ACTIVE",
          ...titlePatch,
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

function sessionTitlePatch(
  job: Record<string, unknown>,
  message: string
): Record<string, string> {
  const existingTitle = typeof job["title"] === "string" ? job["title"].trim() : "";
  const existingFirstMessage = typeof job["firstUserMessage"] === "string"
    ? job["firstUserMessage"].trim()
    : "";
  if (existingTitle && existingFirstMessage) return {};

  const clean = message.replace(/\s+/gu, " ").trim();
  if (!clean) return {};

  return {
    ...(!existingFirstMessage ? { firstUserMessage: clean } : {}),
    ...(!existingTitle ? { title: clean.slice(0, 72) } : {})
  };
}

interface TavilySearchResult {
  title?: unknown;
  url?: unknown;
  content?: unknown;
}

interface TavilySearchResponse {
  query?: unknown;
  answer?: unknown;
  results?: unknown;
}

async function searchWebForChatTurn(message: string): Promise<Parameters<typeof runChatTurn>[0]["webContext"] | undefined> {
  const apiKey = process.env.TAVILY_API_KEY?.trim();
  if (!apiKey || !shouldSearchWeb(message)) return undefined;

  const response = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      query: message.trim(),
      search_depth: "basic",
      topic: looksNewsy(message) ? "news" : "general",
      include_answer: "basic",
      max_results: 4,
      include_raw_content: false
    })
  });

  if (!response.ok) {
    console.warn("Tavily search failed", {
      status: response.status,
      body: await safeReadText(response)
    });
    return undefined;
  }

  const data = await response.json() as TavilySearchResponse;
  const results = Array.isArray(data.results)
    ? data.results
        .filter((item): item is TavilySearchResult => typeof item === "object" && item !== null)
        .map((item) => ({
          title: String(item.title ?? "").trim(),
          url: String(item.url ?? "").trim(),
          content: String(item.content ?? "").replace(/\s+/gu, " ").trim().slice(0, 700)
        }))
        .filter((item) => item.title && item.url && item.content)
    : [];

  if (results.length === 0) return undefined;
  return {
    query: typeof data.query === "string" ? data.query : message.trim(),
    ...(typeof data.answer === "string" && data.answer.trim() ? { answer: data.answer.trim().slice(0, 1200) } : {}),
    results
  };
}

function shouldSearchWeb(message: string): boolean {
  return /\b(web|search|look up|latest|current|today|news|research|source|sources|fact check|real world|true story|based on)\b/iu.test(message);
}

function looksNewsy(message: string): boolean {
  return /\b(latest|current|today|news|recent|this week|this month|2026)\b/iu.test(message);
}

async function safeReadText(response: Response): Promise<string> {
  try {
    return (await response.text()).replace(/\s+/gu, " ").trim().slice(0, 400);
  } catch {
    return "unreadable response body";
  }
}
