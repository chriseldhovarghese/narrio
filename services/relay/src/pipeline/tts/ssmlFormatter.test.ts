import { describe, expect, it } from "vitest";
import {
  extractModuleProseBlocks,
  formatTtsSsml,
  isValidSsml,
  textContentFromSsml
} from "./ssmlFormatter.js";
import { parseElevenLabsSsmlSegments } from "./elevenLabsTts.js";

const SAMPLE_NMD = `---
title: Ember Finds the Moon
author: Narrio
ageRange: 5-7
defaultVoice: narrator-soft
defaultPace: 1.0
defaultMood: cozy
---

# Chapter 1
{mood: dramatic, pace: 0.95, voice: narrator-low}

The cave door creaked [pause: 500ms] and Ember stepped outside.
[voice: moon] "I have been waiting," said the moon.
`;

describe("formatTtsSsml", () => {
  it("composes intro, module prose, and outro under a speak root", () => {
    const ssml = formatTtsSsml({
      moduleNmd: SAMPLE_NMD,
      bridges: {
        intro: "Previously, Ember found a silver key.",
        outro: "Next, the mountain begins to sing."
      },
      defaultVoice: "narrator"
    });

    expect(ssml.startsWith("<speak>")).toBe(true);
    expect(ssml.endsWith("</speak>")).toBe(true);
    expect(isValidSsml(ssml)).toBe(true);
    expect(textContentFromSsml(ssml)).toContain("Previously, Ember found a silver key.");
    expect(textContentFromSsml(ssml)).toContain("The cave door creaked");
    expect(textContentFromSsml(ssml)).toContain("Next, the mountain begins to sing.");
  });

  it("strips frontmatter, headings, and metadata lines from narrated text", () => {
    const blocks = extractModuleProseBlocks(SAMPLE_NMD);
    expect(blocks.join("\n")).not.toContain("title:");
    expect(blocks.join("\n")).not.toContain("# Chapter");
    expect(blocks.join("\n")).not.toContain("{mood:");
  });

  it("maps bracket directives to safe SSML", () => {
    const ssml = formatTtsSsml({
      moduleNmd: "Hello [pause: medium] [voice: luna] moon.",
      bridges: { intro: "", outro: "" }
    });

    expect(ssml).toContain('<break time="600ms"/>');
    expect(ssml).toContain('<voice name="luna">');
    expect(isValidSsml(ssml)).toBe(true);
  });

  it("preserves ElevenLabs v3 multiword audio tags in voice turns", () => {
    const ssml = formatTtsSsml({
      moduleNmd: "[voice: Bella][clears throat]Hello there. [gentle footsteps]The hallway answered.",
      bridges: { intro: "", outro: "" }
    });

    expect(parseElevenLabsSsmlSegments(ssml, "default")).toEqual([
      {
        voiceName: "Bella",
        text: "[clears throat] Hello there. [gentle footsteps] The hallway answered."
      }
    ]);
    expect(isValidSsml(ssml)).toBe(true);
  });

  it("maps angle directives and escapes unknown markup", () => {
    const ssml = formatTtsSsml({
      moduleNmd:
        '<voice name="guide"><prosody rate="slow" pitch="+1st">Careful & kind</prosody></voice> <pause duration="0.5s"/> <script>alert()</script>',
      bridges: { intro: "", outro: "" }
    });

    expect(ssml).toContain('<voice name="guide">');
    expect(ssml).toContain('<prosody rate="slow" pitch="+1st">');
    expect(ssml).toContain('<break time="0.5s"/>');
    expect(ssml).toContain("&lt;script&gt;alert()&lt;/script&gt;");
    expect(isValidSsml(ssml)).toBe(true);
  });

  it("escapes bridge and body text", () => {
    const ssml = formatTtsSsml({
      moduleNmd: "5 < 7 & 9 > 3",
      bridges: { intro: 'A "quoted" intro & more', outro: "Done <now>" },
      defaultVoice: "narrator"
    });

    expect(ssml).toContain("5 &lt; 7 &amp; 9 &gt; 3");
    expect(ssml).toContain("Done &lt;now&gt;");
    expect(isValidSsml(ssml)).toBe(true);
  });

  it("returns a valid empty speak element for empty input", () => {
    expect(formatTtsSsml({ moduleNmd: "", bridges: { intro: "", outro: "" } })).toBe("<speak/>");
    expect(isValidSsml("<speak/>")).toBe(true);
  });
});
