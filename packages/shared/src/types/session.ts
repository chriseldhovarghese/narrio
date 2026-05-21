import type { TimestampLike } from "./_common.js";

export type SessionStatus = "ACTIVE" | "COMPLETED" | "ABANDONED";

/**
 * A "Session" here is a chat-thread session for story creation (ChatGPT-style
 * sidebar). It is distinct from any realtime playback session.
 */
export interface GenerationSession {
  id: string;
  uid: string;
  title: string;
  status: SessionStatus;
  jobId: string | null;
  storyId: string | null;
  messageCount: number;
  createdAt: TimestampLike;
  lastMessageAt: TimestampLike;
  completedAt: TimestampLike | null;
}
