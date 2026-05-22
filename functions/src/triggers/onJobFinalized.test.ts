import { describe, expect, it } from "vitest";
import { shouldCreateStoryForJobChange } from "./onJobFinalized.js";

describe("shouldCreateStoryForJobChange", () => {
  it("accepts DONE and FINALIZED jobs without a story link", () => {
    expect(shouldCreateStoryForJobChange({ after: { status: "DONE" } })).toBe(true);
    expect(shouldCreateStoryForJobChange({ after: { status: "FINALIZED" } })).toBe(true);
  });

  it("ignores non-finalized jobs and already-linked jobs", () => {
    expect(shouldCreateStoryForJobChange({ after: { status: "PENDING" } })).toBe(false);
    expect(shouldCreateStoryForJobChange({ after: { status: "PREVIEW_READY" } })).toBe(false);
    expect(
      shouldCreateStoryForJobChange({ after: { status: "DONE", storyId: "story-1" } })
    ).toBe(false);
  });

  it("allows retrying a finalized job that still lacks storyId", () => {
    expect(
      shouldCreateStoryForJobChange({
        before: { status: "DONE" },
        after: { status: "DONE" }
      })
    ).toBe(true);
  });

  it("ignores a finalized job that was already linked before this write", () => {
    expect(
      shouldCreateStoryForJobChange({
        before: { status: "DONE", storyId: "story-1" },
        after: { status: "DONE" }
      })
    ).toBe(false);
  });
});
