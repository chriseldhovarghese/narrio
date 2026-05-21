export interface OpenAiTtsRequest {
  text: string;
  voice: string;
}

export async function streamOpenAiTts(_request: OpenAiTtsRequest): Promise<never> {
  throw new Error("OpenAI TTS fallback is not implemented yet.");
}
