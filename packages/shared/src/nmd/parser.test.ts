import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { compileNmd } from "./compiler.js";
import { parseInlineContent, parseNmd, stripNarrioDirectives } from "./parser.js";
import { NMD_SENTENCE_BREAK } from "./spec.js";

const fixturesDir = join(import.meta.dirname, "fixtures");

describe("parseNmd", () => {
  it("parses frontmatter", () => {
    const document = parseNmd(readFixture("basic-emotion.nmd"));
    expect(document.frontmatter.title).toBe("The Curious Dragon");
    expect(document.frontmatter.defaultPace).toBe(1);
  });

  it("parses chapters", () => {
    const document = parseNmd(readFixture("basic-emotion.nmd"));
    expect(document.chapters).toHaveLength(1);
    expect(document.chapters[0]?.heading).toBe("Chapter 1: The Cave");
  });

  it("parses chapter metadata", () => {
    const document = parseNmd(readFixture("chapter-overrides.nmd"));
    expect(document.chapters[0]?.metadata).toEqual({
      mood: "dramatic",
      pace: 1.05,
      ambient: "rain",
      voice: "narrator-storm"
    });
  });

  it("parses paragraphs as blocks", () => {
    const document = parseNmd(readFixture("character-pitch.nmd"));
    expect(document.chapters[0]?.blocks).toHaveLength(2);
  });

  it("requires frontmatter", () => {
    expect(() => parseNmd("# Chapter 1\ntext")).toThrow("NMD must start with frontmatter.");
  });

  it("requires chapter headings", () => {
    expect(() =>
      parseNmd(`---
title: Test
author: Test
ageRange: 5-7
defaultVoice: narrator
defaultPace: 1.0
defaultMood: cozy
---

No chapter`)
    ).toThrow("Expected chapter heading, found: No chapter");
  });

  it("requires required frontmatter fields", () => {
    expect(() =>
      parseNmd(`---
title: Test
author: Test
defaultVoice: narrator
defaultPace: 1.0
defaultMood: cozy
---

# Chapter 1
Hello`)
    ).toThrow("Missing required frontmatter field: ageRange");
  });

  it("normalizes windows newlines", () => {
    const document = parseNmd(readFixture("basic-emotion.nmd").replaceAll("\n", "\r\n"));
    expect(document.chapters[0]?.blocks[0]?.raw.includes("\r")).toBe(false);
  });
});

describe("parseInlineContent", () => {
  it("parses text only", () => {
    const nodes = parseInlineContent("Hello there.");
    expect(nodes).toEqual([{ type: "text", value: "Hello there." }]);
  });

  it("parses emotion directives", () => {
    const nodes = parseInlineContent("Hello [emotion: curious] there");
    expect(nodes[1]).toMatchObject({ type: "directive", kind: "emotion", value: "curious" });
  });

  it("parses expression directives", () => {
    const nodes = parseInlineContent("[whispering] Hello");
    expect(nodes[0]).toMatchObject({ type: "directive", kind: "expression", name: "whispering" });
  });

  it("parses ElevenLabs-style expression tags", () => {
    const nodes = parseInlineContent("[sighs] Hello [mischievously]there");
    expect(nodes[0]).toMatchObject({ type: "directive", kind: "expression", name: "sighs" });
    expect(nodes[2]).toMatchObject({ type: "directive", kind: "expression", name: "mischievously" });
  });

  it("parses pace directives", () => {
    const nodes = parseInlineContent("[pace: 0.95] Hello");
    expect(nodes[0]).toMatchObject({ type: "directive", kind: "pace", value: "0.95" });
  });

  it("parses pitch directives", () => {
    const nodes = parseInlineContent("[pitch: -2st] Hello");
    expect(nodes[0]).toMatchObject({ type: "directive", kind: "pitch", value: "-2st" });
  });

  it("parses character directives", () => {
    const nodes = parseInlineContent("[character: dragon] Hello");
    expect(nodes[0]).toMatchObject({ type: "directive", kind: "character", value: "dragon" });
  });

  it("parses voice directives", () => {
    const nodes = parseInlineContent("[voice: Bella] Hello");
    expect(nodes[0]).toMatchObject({ type: "directive", kind: "voice", value: "Bella" });
  });

  it("parses ElevenLabs multiword audio tags", () => {
    const nodes = parseInlineContent("[clears throat] Hello [gentle footsteps]there");
    expect(nodes[0]).toMatchObject({ type: "directive", kind: "expression", name: "clears throat" });
    expect(nodes[2]).toMatchObject({ type: "directive", kind: "expression", name: "gentle footsteps" });
  });

  it("parses pause directives", () => {
    const nodes = parseInlineContent("[pause: medium] Hello");
    expect(nodes[0]).toMatchObject({ type: "directive", kind: "pause", value: "medium" });
  });

  it("parses soundscape directives", () => {
    const nodes = parseInlineContent("[soundscape: rain] Hello");
    expect(nodes[0]).toMatchObject({ type: "directive", kind: "soundscape", value: "rain" });
  });

  it("marks unknown directives", () => {
    const nodes = parseInlineContent("[dance: lively] Hello");
    expect(nodes[0]).toMatchObject({ type: "directive", kind: "unknown", name: "dance" });
  });

  it("parses sentence break markers", () => {
    const nodes = parseInlineContent(`Hello${NMD_SENTENCE_BREAK}there`);
    expect(nodes[1]).toEqual({ type: "sentence_break" });
  });

  it("preserves directive order", () => {
    const nodes = parseInlineContent("[character: dragon] [emotion: curious] Hello");
    expect(nodes[0]).toMatchObject({ kind: "character" });
    expect(nodes[2]).toMatchObject({ kind: "emotion" });
  });

  it("merges adjacent text nodes", () => {
    const nodes = parseInlineContent(`Hello ${NMD_SENTENCE_BREAK} there`);
    expect(nodes[0]).toEqual({ type: "text", value: "Hello " });
    expect(nodes[2]).toEqual({ type: "text", value: " there" });
  });
});

describe("stripNarrioDirectives", () => {
  it("removes inline directives", () => {
    expect(stripNarrioDirectives("Hello [whispering] there")).toBe("Hello  there");
  });

  it("removes ElevenLabs multiword audio tags", () => {
    expect(stripNarrioDirectives("Hello [clears throat] there")).toBe("Hello  there");
  });

  it("removes chapter metadata lines", () => {
    expect(stripNarrioDirectives("{mood: cozy}\nHello")).toBe("Hello");
  });

  it("removes sentence break markers", () => {
    expect(stripNarrioDirectives(`Hello${NMD_SENTENCE_BREAK}there`)).toBe("Hellothere");
  });
});

describe("compileNmd", () => {
  it("matches fixture output for basic emotion", () => {
    expect(compileNmd(readFixture("basic-emotion.nmd")).ssml).toBe(readFixture("basic-emotion.ssml"));
  });

  it("matches fixture output for chapter overrides", () => {
    expect(compileNmd(readFixture("chapter-overrides.nmd")).ssml).toBe(readFixture("chapter-overrides.ssml"));
  });

  it("matches fixture output for expressions and pauses", () => {
    expect(compileNmd(readFixture("expressions-and-pauses.nmd")).ssml).toBe(readFixture("expressions-and-pauses.ssml"));
  });

  it("matches fixture output for soundscape and sentence breaks", () => {
    expect(compileNmd(readFixture("soundscape-breaks.nmd")).ssml).toBe(readFixture("soundscape-breaks.ssml"));
  });

  it("matches fixture output for character and pitch", () => {
    expect(compileNmd(readFixture("character-pitch.nmd")).ssml).toBe(readFixture("character-pitch.ssml"));
  });

  it("compiles voice directives and multiword audio tags", () => {
    const result = compileNmd(`---
title: Test
author: Test
ageRange: 5-7
defaultVoice: narrator
defaultPace: 1.0
defaultMood: cozy
---

# Chapter 1
[voice: Bella][clears throat]Hello there.`);

    expect(result.ssml).toContain('<voice name="Bella">');
    expect(result.ssml).toContain("[clears throat] Hello there.");
  });

  it("collects unknown directives without failing", () => {
    const result = compileNmd(readFixture("unknown-directive.nmd"));
    expect(result.unknownDirectives).toHaveLength(1);
    expect(result.unknownDirectives[0]?.name).toBe("dance");
  });

  it("emits ambient cues for chapter defaults and inline changes", () => {
    const result = compileNmd(readFixture("soundscape-breaks.nmd"));
    expect(result.ambientCues.map((cue) => cue.ambient)).toEqual(["ocean", "wind"]);
  });

  it("emits caption marks for sentence breaks", () => {
    const result = compileNmd(readFixture("soundscape-breaks.nmd"));
    expect(result.captionMarks).toHaveLength(1);
    expect(result.captionMarks[0]?.kind).toBe("sentence_break");
  });

  it("normalizes named pauses", () => {
    const result = compileNmd(readFixture("expressions-and-pauses.nmd"));
    expect(result.ssml.includes('time="600ms"')).toBe(true);
  });

  it("is pure for identical input", () => {
    const source = readFixture("character-pitch.nmd");
    const first = compileNmd(source);
    const second = compileNmd(source);
    expect(first).toEqual(second);
  });
});

function readFixture(name: string): string {
  return readFileSync(join(fixturesDir, name), "utf8")
    .replaceAll("\\u23b5", NMD_SENTENCE_BREAK)
    .trim();
}
