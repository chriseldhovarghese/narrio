import { describe, expect, it } from "vitest";
import { shouldRunPreviewForJobChange } from "./onPreviewRequested.js";

describe("shouldRunPreviewForJobChange", () => {
  it("runs when a generate job enters PREVIEWING", () => {
    expect(
      shouldRunPreviewForJobChange({
        before: { track: "generate", status: "DRAFT" },
        after: { track: "generate", status: "PREVIEWING" }
      })
    ).toBe(true);
  });

  it("does not rerun for repeated PREVIEWING writes", () => {
    expect(
      shouldRunPreviewForJobChange({
        before: { track: "generate", status: "PREVIEWING" },
        after: { track: "generate", status: "PREVIEWING" }
      })
    ).toBe(false);
  });

  it("ignores non-generate jobs, completed previews, and already-linked jobs", () => {
    expect(
      shouldRunPreviewForJobChange({
        before: { track: "import", status: "DRAFT" },
        after: { track: "import", status: "PREVIEWING" }
      })
    ).toBe(false);
    expect(
      shouldRunPreviewForJobChange({
        before: { track: "generate", status: "PREVIEWING" },
        after: { track: "generate", status: "PREVIEW_READY" }
      })
    ).toBe(false);
    expect(
      shouldRunPreviewForJobChange({
        before: { track: "generate", status: "DRAFT" },
        after: { track: "generate", status: "PREVIEWING", storyId: "story-1" }
      })
    ).toBe(false);
  });
});
