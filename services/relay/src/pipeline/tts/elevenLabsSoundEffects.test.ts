import { describe, expect, it, vi } from "vitest";
import {
  createElevenLabsSoundEffectsClient,
  type ElevenLabsSoundEffectsFetch
} from "./elevenLabsSoundEffects.js";

function buildFetch(audio: Uint8Array, status = 200): ElevenLabsSoundEffectsFetch {
  return vi.fn(async () => ({
    ok: status < 400,
    status,
    statusText: status < 400 ? "OK" : "Bad Request",
    headers: { get: (name: string) => (name.toLowerCase() === "content-type" ? "audio/mpeg" : null) },
    arrayBuffer: async () => audio.buffer.slice(0) as ArrayBuffer,
    text: async () => "error body"
  }));
}

describe("createElevenLabsSoundEffectsClient", () => {
  it("posts the prompt to /v1/sound-generation with clamped duration", async () => {
    const fetchMock = buildFetch(new Uint8Array([1, 2, 3]));
    const client = createElevenLabsSoundEffectsClient({
      apiKey: "test-key",
      fetch: fetchMock
    });

    const result = await client.synthesize({ prompt: "door creaks", durationSec: 100 });

    expect(result.audio).toEqual(Buffer.from([1, 2, 3]));
    expect(result.durationSec).toBe(30);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = (fetchMock as ReturnType<typeof vi.fn>).mock.calls[0] as [
      string,
      { method: string; headers: Record<string, string>; body: string }
    ];
    expect(url).toContain("/v1/sound-generation?output_format=");
    expect(init.method).toBe("POST");
    expect(init.headers["xi-api-key"]).toBe("test-key");
    const body = JSON.parse(init.body) as Record<string, unknown>;
    expect(body["text"]).toBe("door creaks");
    expect(body["duration_seconds"]).toBe(30);
    expect(body["model_id"]).toBe("eleven_text_to_sound_v2");
  });

  it("applies env-driven defaults when request omits duration", async () => {
    const originalDuration = process.env.ELEVENLABS_SFX_DEFAULT_DURATION;
    const originalInfluence = process.env.ELEVENLABS_SFX_PROMPT_INFLUENCE;
    process.env.ELEVENLABS_SFX_DEFAULT_DURATION = "3.5";
    process.env.ELEVENLABS_SFX_PROMPT_INFLUENCE = "0.7";

    try {
      const fetchMock = buildFetch(new Uint8Array([0]));
      const client = createElevenLabsSoundEffectsClient({
        apiKey: "test-key",
        fetch: fetchMock
      });

      await client.synthesize({ prompt: "soft chime" });

      const init = (fetchMock as ReturnType<typeof vi.fn>).mock.calls[0]?.[1] as { body: string };
      const body = JSON.parse(init.body) as Record<string, unknown>;
      expect(body["duration_seconds"]).toBe(3.5);
      expect(body["prompt_influence"]).toBe(0.7);
    } finally {
      if (originalDuration === undefined) delete process.env.ELEVENLABS_SFX_DEFAULT_DURATION;
      else process.env.ELEVENLABS_SFX_DEFAULT_DURATION = originalDuration;
      if (originalInfluence === undefined) delete process.env.ELEVENLABS_SFX_PROMPT_INFLUENCE;
      else process.env.ELEVENLABS_SFX_PROMPT_INFLUENCE = originalInfluence;
    }
  });

  it("throws when the response is not ok", async () => {
    const fetchMock = buildFetch(new Uint8Array([0]), 500);
    const client = createElevenLabsSoundEffectsClient({
      apiKey: "test-key",
      fetch: fetchMock
    });

    await expect(client.synthesize({ prompt: "wind rustling" })).rejects.toThrow(
      /ElevenLabs sound-generation request failed/
    );
  });

  it("rejects empty prompts", async () => {
    const client = createElevenLabsSoundEffectsClient({
      apiKey: "test-key",
      fetch: buildFetch(new Uint8Array([0]))
    });

    await expect(client.synthesize({ prompt: " " })).rejects.toThrow(/prompt is required/);
  });
});
