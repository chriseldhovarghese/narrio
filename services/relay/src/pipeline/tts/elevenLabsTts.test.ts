import { describe, expect, it, vi } from "vitest";
import type { TtsRequest } from "@narrio/shared";
import {
  createElevenLabsTtsClient,
  parseElevenLabsSsmlSegments,
  type ElevenLabsFetch
} from "./elevenLabsTts.js";

const request: TtsRequest = {
  ssml:
    '<speak><p><voice name="narrator"><prosody rate="90%" volume="soft">Hello moon.</prosody></voice><break time="600ms"/><voice name="ember"><prosody rate="108%">We found it!</prosody></voice></p></speak>',
  voice: {
    voiceId: "default",
    paceMultiplier: 1,
    style: "warm"
  },
  storyId: "story-1",
  moduleId: "module-1"
};

describe("ElevenLabsTtsClient", () => {
  it("uses Text to Dialogue for mapped character turns", async () => {
    const calls: Array<{ url: string; body: Record<string, unknown>; headers: Record<string, string> }> = [];
    const fetch = vi.fn(async (url, init) => {
      calls.push({
        url,
        body: JSON.parse(init.body) as Record<string, unknown>,
        headers: init.headers
      });
      return okAudioResponse("mp3-bytes", "audio/mpeg");
    }) satisfies ElevenLabsFetch;

    const client = createElevenLabsTtsClient({
      apiKey: "test-key",
      defaultVoiceId: "voice-default-123456",
      voiceIdMap: {
        narrator: "voice-narrator-123456",
        ember: "voice-ember-123456"
      },
      fetch
    });

    const result = await client.synthesize(request);

    expect(result.audio.toString("utf8")).toBe("mp3-bytes");
    expect(result.contentType).toBe("audio/mpeg");
    expect(result.durationSec).toBeGreaterThan(0);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toContain("/v1/text-to-dialogue?output_format=mp3_44100_128");
    expect(calls[0]?.headers["xi-api-key"]).toBe("test-key");
    expect(calls[0]?.body["model_id"]).toBe("eleven_v3");
    expect(calls[0]?.body["inputs"]).toEqual([
      {
        text: "[whispers] Hello moon. [pause]",
        voice_id: "voice-narrator-123456"
      },
      {
        text: "[excited] We found it!",
        voice_id: "voice-ember-123456"
      }
    ]);
  });

  it("uses Text to Speech with the default voice when no character map is present", async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetch = vi.fn(async (url, init) => {
      calls.push({
        url,
        body: JSON.parse(init.body) as Record<string, unknown>
      });
      return okAudioResponse("mp3-bytes", "audio/mpeg");
    }) satisfies ElevenLabsFetch;

    const client = createElevenLabsTtsClient({
      apiKey: "test-key",
      defaultVoiceId: "voice-default-123456",
      fetch
    });

    await client.synthesize(request);

    expect(calls[0]?.url).toContain("/v1/text-to-speech/voice-default-123456");
    expect(calls[0]?.body["text"]).toBe(
      "[whispers] Hello moon. [pause] [excited] We found it!"
    );
    expect(calls[0]?.body["voice_settings"]).toMatchObject({
      stability: 0.45,
      similarity_boost: 0.8,
      style: 0.35,
      use_speaker_boost: true,
      speed: 1
    });
  });

  it("does not silently flatten oversized multi-voice dialogue into one voice", async () => {
    const fetch = vi.fn(async () => okAudioResponse("mp3-bytes", "audio/mpeg")) satisfies ElevenLabsFetch;
    const longRequest: TtsRequest = {
      ...request,
      ssml: `<speak><voice name="narrator">${"narrator ".repeat(180)}</voice><voice name="ember">${"ember ".repeat(180)}</voice></speak>`
    };
    const client = createElevenLabsTtsClient({
      apiKey: "test-key",
      defaultVoiceId: "voice-default-123456",
      voiceIdMap: {
        narrator: "voice-narrator-123456",
        ember: "voice-ember-123456"
      },
      maxDialogueCharacters: 200,
      fetch
    });

    await expect(client.synthesize(longRequest)).rejects.toThrow(/Split this module/u);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("fails clearly when required ElevenLabs config is missing", () => {
    expect(() => createElevenLabsTtsClient({ apiKey: "", defaultVoiceId: "voice-default" })).toThrow(
      /ELEVENLABS_API_KEY/u
    );
    expect(() => createElevenLabsTtsClient({ apiKey: "test-key", defaultVoiceId: "" })).toThrow(
      /ELEVENLABS_VOICE_ID_DEFAULT/u
    );
  });

  it("surfaces ElevenLabs response errors without leaking secrets", async () => {
    const fetch = vi.fn(async () => ({
      ok: false,
      status: 422,
      statusText: "Unprocessable Entity",
      headers: { get: () => "application/json" },
      async arrayBuffer() {
        return new ArrayBuffer(0);
      },
      async text() {
        return '{"detail":"bad voice"}';
      }
    })) satisfies ElevenLabsFetch;
    const client = createElevenLabsTtsClient({
      apiKey: "test-key",
      defaultVoiceId: "voice-default-123456",
      fetch
    });

    await expect(client.synthesize(request)).rejects.toThrow(/bad voice/u);
  });
});

describe("parseElevenLabsSsmlSegments", () => {
  it("extracts voice turns and expressive cue hints from generated SSML", () => {
    expect(parseElevenLabsSsmlSegments(request.ssml, "default")).toEqual([
      {
        voiceName: "narrator",
        text: "[whispers] Hello moon. [pause]"
      },
      {
        voiceName: "ember",
        text: "[excited] We found it!"
      }
    ]);
  });

  it("preserves explicit ElevenLabs bracket tags", () => {
    expect(
      parseElevenLabsSsmlSegments(
        '<speak><voice name="narrator"><prosody rate="108%">[laughs] There it is.</prosody></voice></speak>'
      )
    ).toEqual([
      {
        voiceName: "narrator",
        text: "[laughs] There it is."
      }
    ]);
  });
});

function okAudioResponse(body: string, contentType: string) {
  const bytes = new Uint8Array(Buffer.from(body));
  return {
    ok: true,
    status: 200,
    statusText: "OK",
    headers: {
      get(name: string) {
        return name.toLowerCase() === "content-type" ? contentType : null;
      }
    },
    async arrayBuffer() {
      return bytes.buffer;
    },
    async text() {
      return body;
    }
  };
}
