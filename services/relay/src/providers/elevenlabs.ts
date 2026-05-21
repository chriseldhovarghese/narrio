export interface ElevenLabsNarrationRequest {
  text: string;
  voiceId: string;
}

export async function streamElevenLabsNarration(_request: ElevenLabsNarrationRequest): Promise<never> {
  throw new Error("ElevenLabs streaming is not implemented yet.");
}
