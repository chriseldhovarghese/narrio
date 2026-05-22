import { describe, expect, it } from "vitest";
import {
  buildEstimatedSentenceTimings,
  createTtsInputHash,
  estimateSpeechDurationSec,
  measureAudioDurationSec,
  textContentFromSsml,
  validateTtsRequest
} from "./ttsClient.js";
import type { TtsRequest } from "@narrio/shared";

const request: TtsRequest = {
  ssml: "<speak><p>Hello, brave moon.</p></speak>",
  voice: {
    voiceId: "narrator",
    paceMultiplier: 1,
    style: "warm"
  },
  storyId: "story-1",
  moduleId: "module-1"
};

describe("createTtsInputHash", () => {
  it("is deterministic for equivalent render inputs", () => {
    expect(createTtsInputHash(request)).toBe(
      createTtsInputHash({
        ...request,
        ssml: "<speak>\n  <p>Hello, brave moon.</p>\n</speak>",
        storyId: "other-story",
        moduleId: "other-module"
      })
    );
  });

  it("changes when the audio-affecting voice changes", () => {
    expect(createTtsInputHash(request)).not.toBe(
      createTtsInputHash({
        ...request,
        voice: { ...request.voice, paceMultiplier: 1.2 }
      })
    );
  });
});

describe("validateTtsRequest", () => {
  it("rejects invalid storage identifiers", () => {
    expect(() => validateTtsRequest({ ...request, moduleId: "bad/path" })).toThrow(
      /path separators/u
    );
  });
});

describe("textContentFromSsml", () => {
  it("extracts speakable text and decodes entities", () => {
    expect(textContentFromSsml("<speak>5 &lt; 7<break time=\"500ms\"/>done &amp; safe</speak>")).toBe(
      "5 < 7 done & safe"
    );
  });

  it("estimates duration using pace multiplier", () => {
    expect(estimateSpeechDurationSec("<speak>one two three four</speak>", 1)).toBeGreaterThan(0);
    expect(estimateSpeechDurationSec("<speak>one two three four</speak>", 2)).toBeLessThan(
      estimateSpeechDurationSec("<speak>one two three four</speak>", 1)
    );
  });

  it("measures MP3 duration from audio frames when available", () => {
    const frameLength = 417;
    const frame = new Uint8Array(frameLength);
    frame[0] = 0xff;
    frame[1] = 0xfb;
    frame[2] = 0x90;
    frame[3] = 0x00;
    const audio = new Uint8Array(frameLength * 10);
    for (let offset = 0; offset < audio.length; offset += frameLength) {
      audio.set(frame, offset);
    }

    expect(measureAudioDurationSec(audio, "audio/mpeg")).toBeCloseTo(0.261, 3);
  });

  it("builds sentence timings against the actual duration", () => {
    const timings = buildEstimatedSentenceTimings("<speak>One short. This one has more words.</speak>", 8);
    expect(timings).toHaveLength(2);
    expect(timings?.at(-1)?.endSec).toBe(8);
    expect((timings?.[1]?.endSec ?? 0) - (timings?.[1]?.startSec ?? 0)).toBeGreaterThan(
      (timings?.[0]?.endSec ?? 0) - (timings?.[0]?.startSec ?? 0)
    );
  });
});
