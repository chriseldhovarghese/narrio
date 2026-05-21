import { describe, expect, it, vi } from "vitest";
import type { TtsRequest } from "@narrio/shared";
import { buildGeminiTtsPrompt, createGeminiTtsClient, type GeminiGenerateContentRequest } from "./geminiTts.js";

const request: TtsRequest = {
  ssml: "<speak><p>Hello <break time=\"500ms\"/> moon.</p></speak>",
  voice: {
    voiceId: "narrator",
    paceMultiplier: 0.95,
    style: "calm",
    pitchShiftSemitones: -1
  },
  storyId: "story-1",
  moduleId: "module-1"
};

describe("GeminiTtsClient", () => {
  it("calls Gemini audio generation and returns decoded audio", async () => {
    const calls: GeminiGenerateContentRequest[] = [];
    const generateContent = vi.fn(async (call: GeminiGenerateContentRequest): Promise<unknown> => {
      calls.push(call);
      return {
        candidates: [
          {
            content: {
              parts: [
                {
                  inlineData: {
                    mimeType: "audio/mpeg",
                    data: Buffer.from("mp3-bytes").toString("base64")
                  }
                }
              ]
            }
          }
        ]
      };
    });

    const client = createGeminiTtsClient({
      client: { models: { generateContent } },
      model: "gemini-test-tts",
      voiceNameMap: { narrator: "Kore" }
    });

    const result = await client.synthesize(request);

    expect(result.audio.toString("utf8")).toBe("mp3-bytes");
    expect(result.durationSec).toBeGreaterThan(0);
    expect(result.contentType).toBe("audio/mpeg");
    expect(calls[0]?.model).toBe("gemini-test-tts");
    expect(calls[0]?.config.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName).toBe("Kore");
    expect(calls[0]?.contents[0]?.parts[0]?.text).toContain("Hello moon.");
  });

  it("surfaces provider responses without inline audio as errors", async () => {
    const client = createGeminiTtsClient({
      client: {
        models: {
          async generateContent(): Promise<unknown> {
            return { candidates: [] };
          }
        }
      }
    });

    await expect(client.synthesize(request)).rejects.toThrow(/no inline audio/u);
  });
});

describe("buildGeminiTtsPrompt", () => {
  it("does not include SSML tags in the narration payload", () => {
    const prompt = buildGeminiTtsPrompt(request.ssml, request.voice);
    expect(prompt).toContain("Delivery style: calm");
    expect(prompt).toContain("Hello moon.");
    expect(prompt).not.toContain("<speak>");
  });
});
