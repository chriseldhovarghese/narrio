import { describe, expect, it } from "vitest";
import {
  applyBracketDirective,
  parseDirectiveToken,
  renderBreak,
  renderTextWithState,
  sanitizeBreakTime,
  sanitizeProsodyAttributes
} from "./directiveMap.js";

describe("directiveMap", () => {
  it("normalizes safe pause values", () => {
    expect(renderBreak("medium")).toBe('<break time="600ms"/>');
    expect(sanitizeBreakTime("bad-value")).toBe("300ms");
  });

  it("sanitizes prosody attributes", () => {
    expect(sanitizeProsodyAttributes({ rate: "0.95", pitch: "+2st", volume: "loud" })).toEqual({
      rate: "95%",
      pitch: "+2st",
      volume: "loud"
    });
    expect(sanitizeProsodyAttributes({ rate: "drop table", pitch: "<bad>" })).toEqual({});
  });

  it("maps bracket mood directives to prosody", () => {
    const directive = parseDirectiveToken("[mood: dramatic]");
    expect(directive).toBeDefined();
    const result = applyBracketDirective(directive!, { prosody: {} });
    expect(result.state.prosody).toMatchObject({ rate: "92%", pitch: "-2st" });
  });

  it("maps bare mood markers to prosody", () => {
    const directive = parseDirectiveToken("[bedtime]");
    expect(directive).toBeDefined();
    const result = applyBracketDirective(directive!, { prosody: {} });
    expect(result.state.prosody).toMatchObject({ rate: "88%", volume: "soft" });
  });

  it("maps ElevenLabs-style expression tags to safe SSML prosody", () => {
    const directive = parseDirectiveToken("[sighs]");
    expect(directive).toBeDefined();
    const result = applyBracketDirective(directive!, { prosody: {} });
    expect(result.state.prosody).toMatchObject({ rate: "90%", volume: "soft" });
  });

  it("preserves ElevenLabs v3 multiword audio tags", () => {
    const directive = parseDirectiveToken("[clears throat]");
    expect(directive).toBeDefined();
    const result = applyBracketDirective(directive!, { prosody: {} });
    expect(result.ssml).toBe("[clears throat] ");
  });

  it("escapes rendered text and attributes", () => {
    expect(renderTextWithState('A < B & "quoted"', { voice: 'A "Voice"', prosody: {} })).toBe(
      '<voice name="A &quot;Voice&quot;">A &lt; B &amp; "quoted"</voice>'
    );
  });
});
