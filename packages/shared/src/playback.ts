export type PlaybackState =
  | "IDLE"
  | "LOADING_STORY"
  | "READY"
  | "NARRATING"
  | "DUCKING"
  | "LISTENING"
  | "RESPONDING"
  | "RESUMING"
  | "PAUSED"
  | "SCRUBBING"
  | "COMPLETE"
  | "ERROR";

export type PlaybackEvent =
  | { type: "STORY_SELECTED"; storyId: string }
  | { type: "FIRST_CHUNK_READY"; chunkId: string }
  | { type: "PLAY" }
  | { type: "PAUSE" }
  | { type: "CHILD_SPEECH_DETECTED" }
  | { type: "CHILD_SPEECH_ENDED" }
  | { type: "RESPONSE_AUDIO_DONE" }
  | { type: "CHUNK_DONE" }
  | { type: "NEXT_CHUNK_READY"; chunkId: string }
  | { type: "SCROLL_STARTED" }
  | { type: "SCROLL_STOPPED" }
  | { type: "SEEK_TO_SENTENCE"; chunkId: string; sentenceIdx: number }
  | { type: "ERROR"; message: string }
  | { type: "RECOVER" }
  | { type: "EXIT" };

export interface PlaybackSnapshot {
  state: PlaybackState;
  storyId: string | null;
  sessionId: string | null;
  currentChunkId: string | null;
  currentSentenceIdx: number;
  pendingSeek: { chunkId: string; sentenceIdx: number } | null;
}
