import { describe, expect, it } from "vitest";
import { exportNmdToMarkdown } from "./markdownExport.js";

const SAMPLE_NMD = `---
title: The Brave Little Dragon
author: Test Author
ageRange: "5-7"
defaultVoice: warm
defaultPace: 1.0
defaultMood: cozy
---

# Chapter 1: The Cave

{mood: cozy, pace: 0.95}

In a cave of [emotion: wonder] shimmering crystals, Ember [pause: 200ms] yawned.

# Chapter 2: The Journey

She set out at dawn.
`;

describe("exportNmdToMarkdown", () => {
  it("returns markdown with frontmatter by default", () => {
    const { markdown, chapterCount } = exportNmdToMarkdown(SAMPLE_NMD);
    expect(markdown).toContain("---");
    expect(markdown).toContain("title:");
    expect(markdown).toContain("The Brave Little Dragon");
    expect(chapterCount).toBe(2);
  });

  it("renders chapter headings under ## (markdown level)", () => {
    const { markdown } = exportNmdToMarkdown(SAMPLE_NMD);
    expect(markdown).toMatch(/## Chapter 1: The Cave/);
    expect(markdown).toMatch(/## Chapter 2: The Journey/);
  });

  it("strips inline Narrio directives by default", () => {
    const { markdown } = exportNmdToMarkdown(SAMPLE_NMD);
    expect(markdown).not.toMatch(/\[emotion:/);
    expect(markdown).not.toMatch(/\[pause:/);
    expect(markdown).toMatch(/Ember\s+yawned\./);
  });

  it("strips chapter metadata lines", () => {
    const { markdown } = exportNmdToMarkdown(SAMPLE_NMD);
    expect(markdown).not.toMatch(/\{mood:/);
  });

  it("can preserve directives if stripDirectives=false", () => {
    const { markdown } = exportNmdToMarkdown(SAMPLE_NMD, { stripDirectives: false });
    expect(markdown).toMatch(/\[emotion:\s*wonder\]/);
  });

  it("can omit frontmatter", () => {
    const { markdown } = exportNmdToMarkdown(SAMPLE_NMD, {
      includeFrontmatter: false,
      includeFooter: false
    });
    expect(markdown.startsWith("---")).toBe(false);
  });

  it("supports a title override", () => {
    const { markdown } = exportNmdToMarkdown(SAMPLE_NMD, { titleOverride: "Custom Title" });
    expect(markdown).toContain("Custom Title");
  });

  it("byteLength matches the markdown utf8 length", () => {
    const { markdown, byteLength } = exportNmdToMarkdown(SAMPLE_NMD);
    expect(byteLength).toBe(Buffer.byteLength(markdown, "utf8"));
  });
});
