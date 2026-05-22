import type { PlaybackToolArgs, PlaybackToolName, RealtimeEvent, RealtimeOrbState } from "@narrio/shared";
import { httpsCallable } from "firebase/functions";
import { ensureAnonymousUser, getFirebase } from "./firebase.js";

export interface RealtimePlaybackSessionRequest {
  storyId: string;
  moduleId: string;
}

export interface RealtimePlaybackSession {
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

export interface PlaybackRailMessage {
  id: string;
  role: "assistant" | "user" | "tool";
  text: string;
  at: number;
}

export async function startRealtimePlaybackSession(
  input: RealtimePlaybackSessionRequest
): Promise<RealtimePlaybackSession> {
  await ensureAnonymousUser();
  const { functions } = getFirebase();
  const callable = httpsCallable<RealtimePlaybackSessionRequest, RealtimePlaybackSession>(
    functions,
    "realtimePlaybackSession"
  );
  const result = await callable(input);
  return result.data;
}

export function initialPlaybackMessages(moduleName: string): PlaybackRailMessage[] {
  return [
    {
      id: "assistant-ready",
      role: "assistant",
      text: `Ready on ${moduleName}. I am listening while the module plays.`,
      at: Date.now()
    }
  ];
}

export function eventForOrbState(moduleId: string, orbState: RealtimeOrbState): RealtimeEvent {
  return {
    kind: orbState === "narrating" ? "audio.started" : orbState === "error" ? "error" : "session.opened",
    moduleId,
    data: { orbState },
    ts: Date.now()
  };
}

export function runLocalPlaybackTool(tool: PlaybackToolArgs): PlaybackRailMessage {
  const label = toolLabel(tool.name);
  return {
    id: `tool-${tool.name}-${Date.now()}`,
    role: "tool",
    text: `${label}: ${toolMessage(tool)}`,
    at: Date.now()
  };
}

function toolLabel(name: PlaybackToolName): string {
  return name.replaceAll("_", " ");
}

function toolMessage(tool: PlaybackToolArgs): string {
  switch (tool.name) {
    case "pause_narration":
      return "Narration paused.";
    case "resume_narration":
      return tool.args.fromTimestampSec !== undefined
        ? `Resuming from ${Math.round(tool.args.fromTimestampSec)}s.`
        : "Resuming from the current position.";
    case "seek_to":
      return `Seeking to ${Math.round(tool.args.timestampSec)}s.`;
    case "next_module":
      return tool.args.ensureReady ? "Moving next. Preparing the next passage." : "Moving next.";
    case "previous_module":
      return "Moving back.";
    case "inject_aside":
      return tool.args.text;
    case "rewrite_module_body":
      return `Rewrite queued for ${tool.args.moduleId}: ${tool.args.instruction}`;
    case "regenerate_tts":
      return `Regeneration queued for ${tool.args.moduleId}.`;
    case "regenerate_paragraph":
      return `Paragraph ${tool.args.paragraphIndex + 1} queued for rewrite.`;
    case "answer_inline":
      return tool.args.answer;
  }
}
