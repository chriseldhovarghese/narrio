import { describe, expect, it, vi } from "vitest";
import type { TtsRequest } from "@narrio/shared";
import {
  buildGeminiTtsPrompt,
  createGeminiTtsClient,
  normalizeGeminiAudio,
  parseAudioMimeType,
  type GeminiGenerateContentRequest
} from "./geminiTts.js";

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

describe("normalizeGeminiAudio", () => {
  it("wraps raw Gemini PCM in a browser-playable WAV container", () => {
    const pcm = Buffer.from([0, 0, 1, 0, 2, 0, 3, 0]);
    const result = normalizeGeminiAudio(pcm, "audio/L16;codec=pcm;rate=24000");

    expect(result.contentType).toBe("audio/wav");
    expect(result.audio.subarray(0, 4).toString("ascii")).toBe("RIFF");
    expect(result.audio.subarray(8, 12).toString("ascii")).toBe("WAVE");
    expect(result.audio.readUInt32LE(24)).toBe(24_000);
    expect(result.audio.subarray(44)).toEqual(pcm);
  });

  it("leaves MP3 bytes unchanged", () => {
    const mp3 = Buffer.from("mp3-bytes");
    const result = normalizeGeminiAudio(mp3, "audio/mpeg");

    expect(result.contentType).toBe("audio/mpeg");
    expect(result.audio).toBe(mp3);
  });

  it("parses PCM mime parameters", () => {
    expect(parseAudioMimeType("audio/L16; rate=24000; channels=1")).toEqual({
      sampleRate: 24_000,
      channels: 1,
      bitsPerSample: 16
    });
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
