import { FieldValue, getFirestore, type DocumentReference } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { compileNmd } from "@narrio/shared";
import { createVertexGeminiClient, runChatTurn, type ChatMessage } from "@narrio/relay/pipeline";
import {
  prepareGenerationPreviewForUser,
  publishGenerationJobForUser
} from "./generationPreview.js";

export interface SendChatTurnRequest {
  jobId: string;
  message: string;
}

export const sendChatTurn = onCall<SendChatTurnRequest>(
  { timeoutSeconds: 300, memory: "1GiB" },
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

    if (isPreparePreviewRequest(request.data.message)) {
      const pendingAction = String(job["pendingAction"] ?? "");
      if (pendingAction !== "prepare_preview") {
        const reply = "I can prepare the final preview now. I will show you the Narrio script and the ElevenLabs SSML before it goes to the library. Reply yes when you want me to prepare it.";
        await jobRef.collection("messages").add({
          role: "assistant",
          content: reply,
          createdAt: FieldValue.serverTimestamp()
        });
        await jobRef.set(
          {
            pendingAction: "prepare_preview",
            activity: FieldValue.delete(),
            updatedAt: FieldValue.serverTimestamp()
          },
          { merge: true }
        );
        return {
          reply,
          document: String(job["enrichedNmd"] ?? job["draftDocument"] ?? "")
        };
      }
    }

    if (String(job["pendingAction"] ?? "") === "prepare_preview" && isConfirmation(request.data.message)) {
      await jobRef.set(
        {
          activity: "PREVIEWING",
          pendingAction: FieldValue.delete(),
          updatedAt: FieldValue.serverTimestamp()
        },
        { merge: true }
      );
      try {
        const preview = await prepareGenerationPreviewForUser({
          firestore,
          jobId: request.data.jobId,
          uid: request.auth.uid
        });
        const reply = preview.status === "PREVIEW_READY"
          ? "The final preview is ready. Review the Narrio script and ElevenLabs SSML on the right. You can ask me for changes, edit the script directly, or tell me to send it to the library."
          : "I prepared a preview, but it needs review before it can be sent to the library.";
        await jobRef.collection("messages").add({
          role: "assistant",
          content: reply,
          createdAt: FieldValue.serverTimestamp()
        });
        await clearJobActivity(jobRef);
        return {
          reply,
          document: preview.nmd
        };
      } catch (caught) {
        await clearJobActivity(jobRef);
        throw caught;
      }
    }

    if (isPublishRequest(request.data.message)) {
      await jobRef.set(
        { activity: "PUBLISHING", updatedAt: FieldValue.serverTimestamp() },
        { merge: true }
      );
      try {
        await publishGenerationJobForUser({
          firestore,
          jobId: request.data.jobId,
          uid: request.auth.uid
        });
        const reply = "Sent to the library. I will keep the session here, and the finished journey will appear as soon as the library pipeline links it.";
        await jobRef.collection("messages").add({
          role: "assistant",
          content: reply,
          createdAt: FieldValue.serverTimestamp()
        });
        await clearJobActivity(jobRef);
        return {
          reply,
          document: String(job["enrichedNmd"] ?? job["draftDocument"] ?? "")
        };
      } catch (caught) {
        await clearJobActivity(jobRef);
        throw caught;
      }
    }

    const llm = createVertexGeminiClient();
    const preferences = (job["preferences"] ?? undefined) as Parameters<typeof runChatTurn>[0]["preferences"];
    const willSearchWeb = shouldSearchWeb(request.data.message);
    await jobRef.set(
      {
        activity: willSearchWeb ? "SEARCHING_WEB" : "WRITING",
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );
    try {
      const webContext = await searchWebForChatTurn(request.data.message);
      await jobRef.set(
        { activity: "WRITING", updatedAt: FieldValue.serverTimestamp() },
        { merge: true }
      );
      const previewMode = String(job["status"] ?? "") === "PREVIEW_READY";
      const result = await runChatTurn(
        {
          jobId: request.data.jobId,
          history,
          userMessage: request.data.message,
          draftDocument: previewMode
            ? String(job["enrichedNmd"] ?? job["draftDocument"] ?? "")
            : String(job["draftDocument"] ?? ""),
          ...(webContext ? { webContext } : {}),
          ...(preferences ? { preferences } : {})
        },
        {
          llm,
          ...(previewMode ? { systemPrompt: PREVIEW_REVISION_PROMPT } : {})
        }
      );

      await jobRef.collection("messages").add({
        role: "assistant",
        content: result.assistantMessage.content,
        createdAt: FieldValue.serverTimestamp(),
        tokens: result.tokens ?? null
      });

      const titlePatch = sessionTitlePatch(job, request.data.message);
      const previewPatch = previewMode
        ? {
            enrichedNmd: result.updatedDocument,
            previewSsml: compileNmd(result.updatedDocument).ssml,
            previewEditedAt: FieldValue.serverTimestamp()
          }
        : { draftDocument: result.updatedDocument };
      await jobRef.set(
        {
          ...previewPatch,
          ...titlePatch,
          activity: FieldValue.delete(),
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
    } catch (caught) {
      await clearJobActivity(jobRef);
      throw caught;
    }
  }
);

const PREVIEW_REVISION_PROMPT = `You are Narrio's final-script editor. The creator is reviewing a Narrio Markdown script that may already contain narration directives such as [laughs], [whispers], [excited], and chapter metadata blocks.

Rules:
- Respond as a concise collaborator.
- Preserve valid Narrio Markdown and all useful ElevenLabs-style bracket cues unless the creator asks to change them.
- Make only the requested revision.
- Keep the full updated final script in the document field.

Output format (strict JSON, no prose around it):
{
  "reply": "<your short conversational reply to the creator>",
  "document": "<the FULL updated Narrio Markdown final script>"
}`;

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

function isPreparePreviewRequest(message: string): boolean {
  return /\b(finalize|finalise|prepare final|final preview|show final|finish this|done with draft|ready to finish|we'?re done|we are done|i'?m done|i am done)\b/iu.test(message);
}

function isPublishRequest(message: string): boolean {
  return /\b(send|publish|move|add)\b.{0,40}\b(library|journey)\b|\b(library|journey)\b.{0,40}\b(send|publish|move|add)\b/iu.test(message);
}

function isConfirmation(message: string): boolean {
  return /^(yes|yep|yeah|ok|okay|sure|do it|go ahead|prepare it|finalize it|finalise it)\.?$/iu.test(message.trim());
}

async function safeReadText(response: Response): Promise<string> {
  try {
    return (await response.text()).replace(/\s+/gu, " ").trim().slice(0, 400);
  } catch {
    return "unreadable response body";
  }
}

async function clearJobActivity(jobRef: DocumentReference): Promise<void> {
  await jobRef.set(
    {
      activity: FieldValue.delete(),
      updatedAt: FieldValue.serverTimestamp()
    },
    { merge: true }
  );
}
