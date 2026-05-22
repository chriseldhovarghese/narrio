import { createHash, randomUUID } from "node:crypto";
import { getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";

export interface RealtimePlaybackSessionRequest {
  storyId: string;
  moduleId: string;
}

export interface RealtimePlaybackSessionResponse {
  sessionId: string;
  provider: "elevenlabs" | "openai" | "stub";
  storyId: string;
  moduleId: string;
  expiresAt: string;
  signedUrl?: string;
  conversationId?: string;
  clientSecret?: string;
  model?: string;
  voice?: string;
  fallbackReason?: string;
}

export const realtimePlaybackSession = onCall<
  RealtimePlaybackSessionRequest,
  Promise<RealtimePlaybackSessionResponse>
>(async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError("unauthenticated", "Sign in to start realtime playback.");
  }

  const { storyId, moduleId } = request.data ?? ({} as RealtimePlaybackSessionRequest);
  if (!storyId || typeof storyId !== "string") {
    throw new HttpsError("invalid-argument", "storyId is required.");
  }
  if (!moduleId || typeof moduleId !== "string") {
    throw new HttpsError("invalid-argument", "moduleId is required.");
  }

  const firestore = getFirestore();
  const storySnap = await firestore.collection("stories").doc(storyId).get();
  const story = storySnap.data();
  if (!storySnap.exists || !story) {
    throw new HttpsError("not-found", "Story not found.");
  }
  if (story["uid"] !== request.auth.uid) {
    throw new HttpsError("permission-denied", "Not your story.");
  }

  const moduleSnap = await firestore.collection("stories").doc(storyId).collection("modules").doc(moduleId).get();
  if (!moduleSnap.exists) {
    throw new HttpsError("not-found", "Module not found.");
  }

  return createRealtimeSession({ storyId, moduleId, uid: request.auth.uid });
});

async function createRealtimeSession(input: {
  storyId: string;
  moduleId: string;
  uid: string;
}): Promise<RealtimePlaybackSessionResponse> {
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  const elevenLabsAgentId =
    process.env.ELEVENLABS_CONVAI_AGENT_ID
    ?? process.env.ELEVENLABS_AGENT_ID
    ?? process.env.ELEVENLABS_DEFAULT_AGENT_ID;
  const elevenLabsApiKey = process.env.ELEVENLABS_API_KEY;

  if (elevenLabsAgentId && elevenLabsApiKey) {
    try {
      const params = new URLSearchParams({
        agent_id: elevenLabsAgentId,
        include_conversation_id: "true"
      });
      const response = await fetch(
        `https://api.elevenlabs.io/v1/convai/conversation/get-signed-url?${params.toString()}`,
        {
          method: "GET",
          headers: {
            "xi-api-key": elevenLabsApiKey,
            "Content-Type": "application/json"
          }
        }
      );
      if (!response.ok) {
        throw new Error(`ElevenLabs signed URL request failed (${response.status}): ${await safeReadText(response)}`);
      }
      const data = await response.json() as { signed_url?: unknown; conversation_id?: unknown };
      if (typeof data.signed_url !== "string" || !data.signed_url.trim()) {
        throw new Error("ElevenLabs signed URL response did not include signed_url.");
      }
      return {
        sessionId: typeof data.conversation_id === "string" ? data.conversation_id : `rt_${randomUUID()}`,
        provider: "elevenlabs",
        storyId: input.storyId,
        moduleId: input.moduleId,
        expiresAt,
        signedUrl: data.signed_url,
        ...(typeof data.conversation_id === "string" ? { conversationId: data.conversation_id } : {})
      };
    } catch (caught) {
      const openAi = await createOpenAiRealtimeSession(input, caught);
      if (openAi) return openAi;
      throw new HttpsError(
        "failed-precondition",
        caught instanceof Error ? caught.message : String(caught)
      );
    }
  }

  const openAi = await createOpenAiRealtimeSession(input, "ElevenLabs realtime agent is not configured.");
  if (openAi) return openAi;

  return {
    sessionId: `rt_${randomUUID()}`,
    provider: "stub",
    storyId: input.storyId,
    moduleId: input.moduleId,
    expiresAt,
    fallbackReason: "No ELEVENLABS_CONVAI_AGENT_ID/ELEVENLABS_AGENT_ID or OPENAI_API_KEY is configured."
  };
}

async function createOpenAiRealtimeSession(
  input: { storyId: string; moduleId: string; uid: string },
  fallbackReason: unknown
): Promise<RealtimePlaybackSessionResponse | null> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;

  const model = process.env.OPENAI_REALTIME_MODEL ?? "gpt-realtime-2";
  const voice = process.env.OPENAI_REALTIME_VOICE ?? "marin";
  const response = await fetch("https://api.openai.com/v1/realtime/client_secrets", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "OpenAI-Safety-Identifier": safetyIdentifier(input.uid)
    },
    body: JSON.stringify({
      session: {
        type: "realtime",
        model,
        audio: {
          output: { voice }
        }
      }
    })
  });
  if (!response.ok) {
    throw new HttpsError(
      "failed-precondition",
      `OpenAI realtime client secret request failed (${response.status}): ${await safeReadText(response)}`
    );
  }

  const data = await response.json() as {
    value?: unknown;
    expires_at?: unknown;
    client_secret?: { value?: unknown; expires_at?: unknown };
  };
  const clientSecret = typeof data.value === "string"
    ? data.value
    : typeof data.client_secret?.value === "string"
      ? data.client_secret.value
      : "";
  if (!clientSecret) {
    throw new HttpsError("failed-precondition", "OpenAI realtime response did not include a client secret.");
  }
  const expiresAt = readOpenAiExpiry(data.expires_at ?? data.client_secret?.expires_at);

  return {
    sessionId: `rt_${randomUUID()}`,
    provider: "openai",
    storyId: input.storyId,
    moduleId: input.moduleId,
    expiresAt,
    clientSecret,
    model,
    voice,
    fallbackReason: fallbackReason instanceof Error ? fallbackReason.message : String(fallbackReason)
  };
}

function readOpenAiExpiry(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value)) {
    return new Date(value * 1000).toISOString();
  }
  return new Date(Date.now() + 15 * 60 * 1000).toISOString();
}

function safetyIdentifier(uid: string): string {
  return createHash("sha256").update(uid).digest("hex");
}

async function safeReadText(response: Response): Promise<string> {
  try {
    return (await response.text()).replace(/\s+/gu, " ").trim().slice(0, 400);
  } catch {
    return "unreadable response body";
  }
}
