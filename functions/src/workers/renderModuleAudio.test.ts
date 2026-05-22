import { describe, expect, it, vi } from "vitest";
import type { TtsRequest } from "@narrio/shared";
import {
  buildModuleAudioStoragePath,
  buildSegmentStoragePath,
  createRenderInputHash,
  renderModuleAudio,
  renderModuleAudioWithSegments,
  type AudioStorageBucket,
  type AudioStorageFile
} from "./renderModuleAudio.js";

const request: TtsRequest = {
  ssml: "<speak><p>Hello, moon.</p></speak>",
  voice: {
    voiceId: "narrator",
    paceMultiplier: 1,
    style: "warm"
  },
  storyId: "story-1",
  moduleId: "module-1"
};

function makeBucket() {
  const saves: Array<{
    path: string;
    body: Buffer;
    options: Parameters<AudioStorageFile["save"]>[1];
  }> = [];
  const signedUrlCalls: Array<{ action: "read"; expires: number | string | Date }> = [];

  const bucket: AudioStorageBucket = {
    file(path) {
      return {
        async save(body, options) {
          saves.push({ path, body, options });
        },
        async getSignedUrl(config) {
          signedUrlCalls.push(config);
          return [`https://storage.test/${path}?signed=1`];
        }
      };
    }
  };

  return { bucket, saves, signedUrlCalls };
}

function makeBucketWithSignedUrlFailure() {
  const saves: Array<{
    path: string;
    body: Buffer;
    options: Parameters<AudioStorageFile["save"]>[1];
  }> = [];

  const bucket: AudioStorageBucket = {
    name: "narrio-test.appspot.com",
    file(path) {
      return {
        async save(body, options) {
          saves.push({ path, body, options });
        },
        async getSignedUrl() {
          throw new Error("signBlob denied");
        }
      };
    }
  };

  return { bucket, saves };
}

describe("renderModuleAudio", () => {
  it("uploads synthesized audio to the module MP3 storage path", async () => {
    const { bucket, saves, signedUrlCalls } = makeBucket();
    const client = {
      synthesize: vi.fn(async () => ({
        audio: Buffer.from("mp3-bytes"),
        durationSec: 12.34567,
        wordTimings: [{ word: "Hello", startSec: 0, endSec: 0.4 }],
        contentType: "audio/mpeg"
      }))
    };

    const result = await renderModuleAudio(request, {
      client,
      bucket,
      now: () => new Date("2026-05-21T00:00:00.000Z")
    });

    expect(client.synthesize).toHaveBeenCalledWith(request);
    expect(saves).toHaveLength(1);
    expect(saves[0]?.path).toBe("audio/story-1/module-1.mp3");
    expect(saves[0]?.body.toString("utf8")).toBe("mp3-bytes");
    expect(saves[0]?.options.contentType).toBe("audio/mpeg");
    expect(saves[0]?.options.metadata.metadata.hash).toBe(result.hash);
    expect(signedUrlCalls[0]?.action).toBe("read");
    expect(result).toEqual({
      audioUrl: "https://storage.test/audio/story-1/module-1.mp3?signed=1",
      audioStoragePath: "audio/story-1/module-1.mp3",
      durationSec: 12.346,
      hash: createRenderInputHash(request),
      wordTimings: [{ word: "Hello", startSec: 0, endSec: 0.4 }]
    });
  });

  it("uses an input hash that is deterministic across provider bytes", async () => {
    const first = await renderModuleAudio(request, {
      client: {
        async synthesize() {
          return { audio: Buffer.from("first"), durationSec: 1 };
        }
      },
      bucket: makeBucket().bucket
    });
    const second = await renderModuleAudio(request, {
      client: {
        async synthesize() {
          return { audio: Buffer.from("second"), durationSec: 1 };
        }
      },
      bucket: makeBucket().bucket
    });

    expect(first.hash).toBe(second.hash);
  });

  it("falls back to a Firebase download URL when signed URL creation fails", async () => {
    const { bucket, saves } = makeBucketWithSignedUrlFailure();
    const result = await renderModuleAudio(request, {
      client: {
        async synthesize() {
          return { audio: Buffer.from("mp3-bytes"), durationSec: 1 };
        }
      },
      bucket
    });

    expect(saves).toHaveLength(1);
    expect(saves[0]?.options.metadata.metadata.firebaseStorageDownloadTokens).toBeTruthy();
    expect(result.audioUrl).toMatch(/^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/narrio-test\.appspot\.com\/o\/audio%2Fstory-1%2Fmodule-1\.mp3\?alt=media&token=/u);
  });

  it("rejects path separators in identifiers", () => {
    expect(() => buildModuleAudioStoragePath("story/1", "module-1")).toThrow(/path separators/u);
  });
});

describe("renderModuleAudioWithSegments", () => {
  it("renders narration and sfx segments, uploads each, and writes a combined mp3", async () => {
    const { bucket, saves } = makeBucket();
    const ttsClient = {
      synthesize: vi.fn(async (request: TtsRequest) => ({
        audio: Buffer.from(`tts:${request.ssml}`),
        durationSec: 4.2,
        contentType: "audio/mpeg"
      }))
    };
    const sfxClient = {
      synthesize: vi.fn(async (req: { prompt: string }) => ({
        audio: Buffer.from(`sfx:${req.prompt}`),
        durationSec: 2.5,
        contentType: "audio/mpeg"
      }))
    };

    const result = await renderModuleAudioWithSegments(
      {
        storyId: "story-1",
        moduleId: "module-1",
        voice: { voiceId: "narrator", paceMultiplier: 1 },
        ssml: "<speak><p>Hello, moon.</p></speak>",
        segments: [
          { kind: "narration", ssml: "<speak><p>She stepped inside.</p></speak>" },
          { kind: "sfx", prompt: "door creaks", durationSec: 2.5 },
          { kind: "narration", ssml: "<speak><p>The room was empty.</p></speak>" }
        ]
      },
      {
        client: ttsClient,
        sfxClient,
        bucket,
        now: () => new Date("2026-05-21T00:00:00.000Z")
      }
    );

    expect(ttsClient.synthesize).toHaveBeenCalledTimes(2);
    expect(sfxClient.synthesize).toHaveBeenCalledWith({ prompt: "door creaks", durationSec: 2.5 });

    const segmentPaths = saves.map((entry) => entry.path);
    expect(segmentPaths).toEqual([
      buildSegmentStoragePath("story-1", "module-1", 0),
      buildSegmentStoragePath("story-1", "module-1", 1),
      buildSegmentStoragePath("story-1", "module-1", 2),
      buildModuleAudioStoragePath("story-1", "module-1")
    ]);

    const combinedSave = saves[saves.length - 1];
    expect(combinedSave?.body.toString("utf8")).toBe(
      "tts:<speak><p>She stepped inside.</p></speak>sfx:door creakstts:<speak><p>The room was empty.</p></speak>"
    );

    expect(result.audioStoragePath).toBe(buildModuleAudioStoragePath("story-1", "module-1"));
    expect(result.durationSec).toBeCloseTo(4.2 + 2.5 + 4.2, 3);
    expect(result.segments).toHaveLength(3);
    expect(result.segments?.[0]?.kind).toBe("narration");
    expect(result.segments?.[1]?.kind).toBe("sfx");
    expect(result.segments?.[1]?.prompt).toBe("door creaks");
  });

  it("throws when given no segments", async () => {
    await expect(
      renderModuleAudioWithSegments(
        {
          storyId: "story-1",
          moduleId: "module-1",
          voice: { voiceId: "narrator", paceMultiplier: 1 },
          ssml: "<speak/>",
          segments: []
        },
        {
          client: { async synthesize() { throw new Error("should not be called"); } },
          sfxClient: { async synthesize() { throw new Error("should not be called"); } },
          bucket: makeBucket().bucket
        }
      )
    ).rejects.toThrow(/at least one segment/);
  });

  it("rejects path separators in segment storage paths", () => {
    expect(() => buildSegmentStoragePath("story/1", "module-1", 0)).toThrow(/path separators/u);
    expect(() => buildSegmentStoragePath("story-1", "module-1", -1)).toThrow(/integer in \[0, 999\]/);
  });
});
