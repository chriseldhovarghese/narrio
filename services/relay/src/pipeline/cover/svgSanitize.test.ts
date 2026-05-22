import { describe, expect, it } from "vitest";
import { sanitizeCoverSvg, SvgSanitizeError } from "./svgSanitize.js";

describe("sanitizeCoverSvg", () => {
  it("keeps safe animated SVG primitives", () => {
    const result = sanitizeCoverSvg(`
      <svg viewBox="0 0 1200 1800">
        <circle cx="600" cy="900" r="120">
          <animate attributeName="opacity" values="0.4;1;0.4" dur="18s" repeatCount="indefinite"/>
        </circle>
      </svg>
    `);

    expect(result.svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(result.svg).toContain("<animate");
    expect(result.dropped).toEqual([]);
  });

  it("strips active content and external references", () => {
    const result = sanitizeCoverSvg(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1800" onclick="alert(1)">
        <script>alert(1)</script>
        <image href="https://example.test/x.png"/>
        <use href="https://example.test/symbol.svg#x"/>
        <circle style="fill:url(javascript:alert(1))"/>
      </svg>
    `);

    expect(result.svg).not.toContain("<script");
    expect(result.svg).not.toContain("<image");
    expect(result.svg).not.toContain("onclick");
    expect(result.svg).not.toContain("https://example.test");
    expect(result.dropped).toContain("script");
    expect(result.dropped).toContain("image-self");
    expect(result.dropped).toContain("event-handler");
    expect(result.dropped).toContain("external-href");
  });

  it("rejects output without an SVG document", () => {
    expect(() => sanitizeCoverSvg("not svg")).toThrow(SvgSanitizeError);
  });
});
