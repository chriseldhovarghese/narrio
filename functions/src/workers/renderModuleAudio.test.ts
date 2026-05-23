import { describe, expect, it, vi } from "vitest";
import type { TtsRequest } from "@narrio/shared";
import {
  buildModuleAudioStoragePath,
  buildSegmentStoragePath,
  concatMp3Segments,
  createRenderInputHash,
  renderModuleAudio,
  renderModuleAudioWithSegments,
  stripLeadingNonAudio,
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
  function mockMp3(payload: string): Buffer {
    return Buffer.concat([
      Buffer.from([0xff, 0xfb]),
      Buffer.from(payload, "utf8")
    ]);
  }

  it("renders narration and sfx segments, uploads each, and writes a combined mp3", async () => {
    const { bucket, saves } = makeBucket();
    const ttsClient = {
      synthesize: vi.fn(async (request: TtsRequest) => ({
        audio: mockMp3(`tts:${request.ssml}`),
        durationSec: 4.2,
        contentType: "audio/mpeg"
      }))
    };
    const sfxClient = {
      synthesize: vi.fn(async (req: { prompt: string }) => ({
        audio: mockMp3(`sfx:${req.prompt}`),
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
    const expectedCombined = Buffer.concat([
      mockMp3("tts:<speak><p>She stepped inside.</p></speak>"),
      mockMp3("sfx:door creaks"),
      mockMp3("tts:<speak><p>The room was empty.</p></speak>")
    ]);
    expect(combinedSave?.body.equals(expectedCombined)).toBe(true);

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

describe("stripLeadingNonAudio", () => {
  function makeFrame(byteCount = 8): Buffer {
    const frame = Buffer.alloc(byteCount);
    frame[0] = 0xff;
    frame[1] = 0xfb;
    for (let index = 2; index < byteCount; index += 1) frame[index] = 0x80 + index;
    return frame;
  }

  function makeId3v2(payloadSize: number): Buffer {
    const header = Buffer.alloc(10 + payloadSize, 0);
    header[0] = 0x49; // 'I'
    header[1] = 0x44; // 'D'
    header[2] = 0x33; // '3'
    header[3] = 0x04; // major version
    header[6] = (payloadSize >> 21) & 0x7f;
    header[7] = (payloadSize >> 14) & 0x7f;
    header[8] = (payloadSize >> 7) & 0x7f;
    header[9] = payloadSize & 0x7f;
    return header;
  }

  it("returns the buffer unchanged when it already starts with a frame sync", () => {
    const frame = makeFrame();
    expect(stripLeadingNonAudio(frame)).toEqual(frame);
  });

  it("skips an ID3v2 header and resumes at the next frame sync", () => {
    const id3 = makeId3v2(32);
    const frame = makeFrame();
    const buffer = Buffer.concat([id3, frame]);
    expect(stripLeadingNonAudio(buffer)).toEqual(frame);
  });

  it("scans past non-audio bytes when no ID3 header is present", () => {
    const noise = Buffer.from([0x00, 0x11, 0x22, 0x33]);
    const frame = makeFrame();
    expect(stripLeadingNonAudio(Buffer.concat([noise, frame]))).toEqual(frame);
  });

  it("returns empty when no frame sync exists", () => {
    expect(stripLeadingNonAudio(Buffer.from([0x00, 0x01, 0x02, 0x03]))).toEqual(Buffer.alloc(0));
  });
});

describe("concatMp3Segments", () => {
  function makeMp3(payload: number[] = [0x80, 0x81]): Buffer {
    return Buffer.concat([
      Buffer.from([0x49, 0x44, 0x33, 0x04, 0x00, 0x00, 0x00, 0x00, 0x00, 0x10]),
      Buffer.alloc(16, 0xaa),
      Buffer.from([0xff, 0xfb, ...payload])
    ]);
  }

  it("keeps the first segment intact and strips ID3 from the rest", () => {
    const first = makeMp3([0x11, 0x12]);
    const second = makeMp3([0x21, 0x22]);
    const combined = concatMp3Segments([first, second]);

    // first 3 bytes still the ID3 magic
    expect(combined.subarray(0, 3).toString("ascii")).toBe("ID3");
    // and the second segment's frame data is appended verbatim with no ID3 block
    expect(combined.includes(Buffer.from([0xff, 0xfb, 0x21, 0x22]))).toBe(true);
    // no second ID3 block anywhere
    const id3Count = countOccurrences(combined, Buffer.from("ID3", "ascii"));
    expect(id3Count).toBe(1);
  });

  it("returns an empty buffer when given no segments", () => {
    expect(concatMp3Segments([])).toEqual(Buffer.alloc(0));
  });

  it("skips empty segments", () => {
    const first = makeMp3();
    const combined = concatMp3Segments([first, Buffer.alloc(0), first]);
    expect(combined.length).toBeGreaterThan(first.length);
  });
});

function countOccurrences(haystack: Buffer, needle: Buffer): number {
  let count = 0;
  let index = haystack.indexOf(needle);
  while (index !== -1) {
    count += 1;
    index = haystack.indexOf(needle, index + 1);
  }
  return count;
}
