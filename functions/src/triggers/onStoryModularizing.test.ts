import { describe, expect, it } from "vitest";
import { shouldRunJourneyCardPipeline } from "./onStoryModularizing.js";

describe("shouldRunJourneyCardPipeline", () => {
  it("runs when a story enters MODULARIZING", () => {
    expect(
      shouldRunJourneyCardPipeline({
        before: { status: "DRAFT" },
        after: { status: "MODULARIZING" }
      })
    ).toBe(true);
  });

  it("does not run for non-modularizing or repeated writes", () => {
    expect(shouldRunJourneyCardPipeline({ after: { status: "READY" } })).toBe(false);
    expect(
      shouldRunJourneyCardPipeline({
        before: { status: "MODULARIZING" },
        after: { status: "MODULARIZING" }
      })
    ).toBe(false);
  });
});
