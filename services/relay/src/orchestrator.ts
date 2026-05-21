export type RelayPlaybackPhase = "idle" | "narrating" | "listening" | "responding" | "resuming";

export interface RelaySessionState {
  sessionId: string;
  storyId: string | null;
  phase: RelayPlaybackPhase;
  currentChunkId: string | null;
  currentSentenceIdx: number;
}

export function createRelaySessionState(sessionId: string): RelaySessionState {
  return {
    sessionId,
    storyId: null,
    phase: "idle",
    currentChunkId: null,
    currentSentenceIdx: 0
  };
}
