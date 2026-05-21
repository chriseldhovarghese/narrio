import { describe, expect, it } from "vitest";
import {
  firstWindowReady,
  selectInitialRenderModules,
  selectPlaybackTriggeredRenderModules
} from "./slidingWindow.js";

describe("slidingWindow", () => {
  const modules = [
    { id: "m1", order: 1, status: "READY" as const },
    { id: "m2", order: 2, status: "PENDING" as const },
    { id: "m3", order: 3, status: "STALE" as const },
    { id: "m4", order: 4, status: "PENDING" as const },
    { id: "m5", order: 5, status: "PENDING" as const }
  ];

  it("selects the first pending/stale modules for bootstrap rendering", () => {
    expect(selectInitialRenderModules(modules, 3).map((module) => module.id)).toEqual(["m2", "m3", "m4"]);
  });

  it("selects the playback lookahead window without exceeding the cap", () => {
    expect(selectPlaybackTriggeredRenderModules(modules, 2, 3).map((module) => module.id)).toEqual([
      "m2",
      "m3",
      "m4"
    ]);
  });

  it("detects when the first window is ready", () => {
    expect(firstWindowReady(modules, 3)).toBe(false);
    expect(
      firstWindowReady(
        [
          { id: "m1", order: 1, status: "READY" },
          { id: "m2", order: 2, status: "READY" },
          { id: "m3", order: 3, status: "READY" },
          { id: "m4", order: 4, status: "PENDING" }
        ],
        3
      )
    ).toBe(true);
  });
});
