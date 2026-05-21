export type RelayClientEvent =
  | { type: "session.resume"; sessionId: string; lastSentenceIdx: number }
  | { type: "narration.request"; chunkId: string; sentenceIdx: number; voiceId?: string }
  | { type: "narration.cancel" }
  | { type: "narration.pause" }
  | { type: "realtime.audio"; pcmBase64: string };

export type RelayServerEvent =
  | { type: "session.ready"; sessionId: string }
  | { type: "narration.audio"; pcmBase64: string; sampleRate: number }
  | { type: "narration.word"; word: string; startMs: number; endMs: number }
  | { type: "response.audio"; pcmBase64: string; sampleRate: number }
  | { type: "response.audio.done" }
  | { type: "fallback_response"; text: string }
  | { type: "error"; message: string; recoverable: boolean };
