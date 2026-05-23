import { describe, expect, it } from "vitest";
import { isSfxCueName, planTtsRenderSegments } from "./renderPlan.js";

describe("planTtsRenderSegments", () => {
  it("returns a single narration segment when there are no sfx cues", () => {
    const segments = planTtsRenderSegments({
      moduleNmd: "[voice: Bella]\"Hello,\" she whispered.",
      bridges: { intro: "Previously, the cave was quiet.", outro: "Next, the wind picked up." }
    });

    expect(segments).toHaveLength(1);
    expect(segments[0]).toMatchObject({ kind: "narration" });
    expect((segments[0] as { text: string }).text).toContain("Previously");
    expect((segments[0] as { text: string }).text).toContain("Bella");
    expect((segments[0] as { text: string }).text).toContain("Next");
  });

  it("splits narration around an sfx cue", () => {
    const segments = planTtsRenderSegments({
      moduleNmd: "She stepped inside. [door creaks] The room was empty.",
      bridges: { intro: "", outro: "" }
    });

    expect(segments).toEqual([
      { kind: "narration", text: "She stepped inside." },
      { kind: "sfx", prompt: "door creaks", tag: "[door creaks]" },
      { kind: "narration", text: "The room was empty." }
    ]);
  });

  it("tolerates underscored and hyphenated cue names", () => {
    const segments = planTtsRenderSegments({
      moduleNmd: "Quiet. [leaves_rustling] More quiet. [door-creaks] End.",
      bridges: { intro: "", outro: "" }
    });

    expect(segments.map((segment) => segment.kind)).toEqual([
      "narration",
      "sfx",
      "narration",
      "sfx",
      "narration"
    ]);
    expect(segments[1]).toMatchObject({ prompt: "leaves rustling" });
    expect(segments[3]).toMatchObject({ prompt: "door creaks" });
  });

  it("does not split on vocal or pacing directives", () => {
    const segments = planTtsRenderSegments({
      moduleNmd: "[whispers]\"Quiet,\" she said. [pause: 500ms] Then she ran.",
      bridges: { intro: "", outro: "" }
    });

    expect(segments).toHaveLength(1);
    expect(segments[0]).toMatchObject({ kind: "narration" });
  });

  it("treats [soundscape: rain] as an sfx cue", () => {
    const segments = planTtsRenderSegments({
      moduleNmd: "Outside, [soundscape: rain] the rain began.",
      bridges: { intro: "", outro: "" }
    });

    expect(segments).toEqual([
      { kind: "narration", text: "Outside," },
      { kind: "sfx", prompt: "rain", tag: "[soundscape: rain]" },
      { kind: "narration", text: "the rain began." }
    ]);
  });

  it("returns an empty plan for empty input", () => {
    expect(planTtsRenderSegments({ moduleNmd: "", bridges: { intro: "", outro: "" } })).toEqual([]);
  });

  it("strips frontmatter, headings, and metadata-line braces from moduleNmd", () => {
    const moduleNmd = [
      "---",
      "title: Ember Finds the Moon",
      "author: Narrio",
      "defaultMood: cozy",
      "---",
      "",
      "# Chapter 1",
      "{mood: cozy, pace: 0.95}",
      "",
      "Quiet steps. [door creaks] The room was empty."
    ].join("\n");

    const segments = planTtsRenderSegments({
      moduleNmd,
      bridges: { intro: "Previously, the cave was quiet.", outro: "Next, the wind picked up." }
    });

    const flatText = segments
      .filter((segment): segment is { kind: "narration"; text: string } => segment.kind === "narration")
      .map((segment) => segment.text)
      .join(" ");
    expect(flatText).not.toContain("title:");
    expect(flatText).not.toContain("author:");
    expect(flatText).not.toContain("defaultMood:");
    expect(flatText).not.toContain("# Chapter 1");
    expect(flatText).toContain("Quiet steps.");
    expect(flatText).toContain("The room was empty.");
    expect(segments.some((segment) => segment.kind === "sfx" && segment.prompt === "door creaks")).toBe(true);
  });

  it("joins bridges around module body", () => {
    const segments = planTtsRenderSegments({
      moduleNmd: "Body. [heartbeat] More body.",
      bridges: { intro: "Intro.", outro: "Outro." }
    });

    expect(segments[0]).toMatchObject({ kind: "narration", text: "Intro.\n\nBody." });
    expect(segments[1]).toMatchObject({ kind: "sfx", prompt: "heartbeat" });
    expect(segments[2]).toMatchObject({ kind: "narration", text: "More body.\n\nOutro." });
  });
});

describe("isSfxCueName", () => {
  it("recognizes known cues regardless of separator", () => {
    expect(isSfxCueName("door creaks")).toBe(true);
    expect(isSfxCueName("Door-Creaks")).toBe(true);
    expect(isSfxCueName("leaves_rustling")).toBe(true);
  });

  it("rejects vocal tags", () => {
    expect(isSfxCueName("whispers")).toBe(false);
    expect(isSfxCueName("sighs")).toBe(false);
  });
});
