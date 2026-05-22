import { createHash, randomUUID } from "node:crypto";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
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
  agentId?: string;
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
  const elevenLabsApiKey = process.env.ELEVENLABS_API_KEY;
  const firestore = getFirestore();

  if (elevenLabsApiKey) {
    try {
      const elevenLabsAgentId = await resolveElevenLabsAgentId({ firestore, apiKey: elevenLabsApiKey });
      if (!elevenLabsAgentId) {
        throw new Error("ElevenLabs realtime agent could not be resolved.");
      }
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
        agentId: elevenLabsAgentId,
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

async function resolveElevenLabsAgentId(input: {
  firestore: Firestore;
  apiKey: string;
}): Promise<string | undefined> {
  const fromEnv =
    process.env.ELEVENLABS_CONVAI_AGENT_ID
    ?? process.env.ELEVENLABS_AGENT_ID
    ?? process.env.ELEVENLABS_DEFAULT_AGENT_ID;
  if (fromEnv?.trim()) return fromEnv.trim();

  const configRef = input.firestore.collection("appConfig").doc("elevenlabsRealtimeAgent");
  const configSnap = await configRef.get();
  const existing = configSnap.data()?.["agentId"];
  if (typeof existing === "string" && existing.trim()) return existing.trim();

  const createdAgentId = await createDefaultElevenLabsAgent(input.apiKey);
  await configRef.set({
    agentId: createdAgentId,
    createdAt: new Date(),
    updatedAt: new Date(),
    source: "auto-created"
  }, { merge: true });
  return createdAgentId;
}

async function createDefaultElevenLabsAgent(apiKey: string): Promise<string> {
  const response = await fetch("https://api.elevenlabs.io/v1/convai/agents/create", {
    method: "POST",
    headers: {
      "xi-api-key": apiKey,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(buildDefaultAgentPayload())
  });

  if (!response.ok) {
    const fallbackResponse = await fetch("https://api.elevenlabs.io/v1/convai/agents/create", {
      method: "POST",
      headers: {
        "xi-api-key": apiKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        name: "Narrio realtime module guide",
        conversation_config: {}
      })
    });
    if (!fallbackResponse.ok) {
      throw new Error(
        `ElevenLabs agent creation failed (${fallbackResponse.status}): ${await safeReadText(fallbackResponse)}`
      );
    }
    const fallbackData = await fallbackResponse.json() as { agent_id?: unknown };
    if (typeof fallbackData.agent_id === "string" && fallbackData.agent_id.trim()) {
      return fallbackData.agent_id.trim();
    }
    throw new Error("ElevenLabs fallback agent creation did not return agent_id.");
  }

  const data = await response.json() as { agent_id?: unknown };
  if (typeof data.agent_id !== "string" || !data.agent_id.trim()) {
    throw new Error("ElevenLabs agent creation did not return agent_id.");
  }
  return data.agent_id.trim();
}

function buildDefaultAgentPayload(): Record<string, unknown> {
  const voiceId =
    process.env.ELEVENLABS_REALTIME_VOICE_ID
    ?? process.env.ELEVENLABS_VOICE_ID_DEFAULT
    ?? process.env.ELEVENLABS_DEFAULT_VOICE_ID
    ?? process.env.ELEVENLABS_VOICE_ID;

  return {
    name: "Narrio realtime module guide",
    tags: ["narrio", "module-playback"],
    conversation_config: {
      agent: {
        first_message: "I am ready. Ask me anything about this module.",
        language: "en",
        prompt: {
          prompt: [
            "You are Narrio's realtime story guide.",
            "Answer questions about the active story module using the runtime variable {{module_context}} and any contextual updates sent by the app.",
            "Keep answers concise, warm, and grounded in the module text.",
            "If asked to change the story, explain the suggestion rather than claiming you changed stored content.",
            "",
            "Active module context:",
            "{{module_context}}"
          ].join("\n")
        }
      },
      conversation: {
        max_duration_seconds: 900,
        client_events: ["audio", "interruption", "user_transcript", "agent_response"]
      },
      ...(voiceId?.trim()
        ? {
            tts: {
              voice_id: voiceId.trim(),
              model_id: process.env.ELEVENLABS_REALTIME_MODEL_ID ?? "eleven_turbo_v2",
              stability: 0.45,
              similarity_boost: 0.8,
              speed: 1
            }
          }
        : {})
    }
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
