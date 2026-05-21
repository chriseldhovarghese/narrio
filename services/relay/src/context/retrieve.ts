export interface RetrievalInput {
  storyId: string;
  currentChunkId: string;
  currentSentenceIdx: number;
  childTranscript: string;
}

export interface RetrievalContext {
  promptContext: string;
  chunkIds: string[];
}

export async function retrieveContext(_input: RetrievalInput): Promise<RetrievalContext> {
  return {
    promptContext: "",
    chunkIds: []
  };
}
