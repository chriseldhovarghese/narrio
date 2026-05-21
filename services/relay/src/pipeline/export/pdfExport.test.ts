import { describe, expect, it } from "vitest";
import { exportNmdToPdf } from "./pdfExport.js";

const SAMPLE_NMD = `---
title: The Brave Little Dragon
author: Test Author
ageRange: "5-7"
defaultVoice: warm
defaultPace: 1.0
defaultMood: cozy
---

# Chapter 1: The Cave

In a cave of shimmering crystals, Ember yawned.

# Chapter 2: The Journey

She set out at dawn and walked until the sun set behind the western ridge.
`;

describe("exportNmdToPdf", () => {
  it("returns a Buffer that starts with the PDF magic header", () => {
    const { pdf } = exportNmdToPdf(SAMPLE_NMD);
    expect(Buffer.isBuffer(pdf)).toBe(true);
    expect(pdf.slice(0, 5).toString("ascii")).toBe("%PDF-");
  });

  it("ends with %%EOF marker", () => {
    const { pdf } = exportNmdToPdf(SAMPLE_NMD);
    const tail = pdf.slice(Math.max(0, pdf.length - 16)).toString("ascii");
    expect(tail).toContain("%%EOF");
  });

  it("contains xref and trailer sections", () => {
    const { pdf } = exportNmdToPdf(SAMPLE_NMD);
    const ascii = pdf.toString("binary");
    expect(ascii).toContain("xref");
    expect(ascii).toContain("trailer");
    expect(ascii).toContain("/Root 1 0 R");
  });

  it("reports chapter and page counts", () => {
    const { chapterCount, pageCount } = exportNmdToPdf(SAMPLE_NMD);
    expect(chapterCount).toBe(2);
    expect(pageCount).toBeGreaterThanOrEqual(1);
  });

  it("byteLength matches buffer length", () => {
    const { pdf, byteLength } = exportNmdToPdf(SAMPLE_NMD);
    expect(byteLength).toBe(pdf.length);
  });

  it("handles an empty-body NMD without crashing", () => {
    const minimal = `---\ntitle: Empty\nauthor: Test\nageRange: "5-7"\ndefaultVoice: warm\ndefaultPace: 1.0\ndefaultMood: cozy\n---\n\n# Chapter 1: Only Heading\n\nA single line.\n`;
    const { pdf, pageCount } = exportNmdToPdf(minimal);
    expect(pdf.length).toBeGreaterThan(100);
    expect(pageCount).toBeGreaterThan(0);
  });
});
