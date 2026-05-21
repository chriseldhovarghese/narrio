import { describe, expect, it } from "vitest";
import { initializeApp, getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import {
  assertPhase2SmokeReady,
  runFirestorePhase2Smoke,
  runInMemoryPhase2Smoke
} from "./phase2Smoke.js";

const liveSmokeEnabled = process.env.NARRIO_PHASE2_SMOKE_LIVE === "1";

describe("phase2Smoke", () => {
  it("proves the Phase 2 pipeline contract in deterministic mode", async () => {
    const summary = await runInMemoryPhase2Smoke();

    assertPhase2SmokeReady(summary);
    expect(summary.moduleCount).toBe(5);
    expect(summary.renderedModuleIds).toEqual(["module-001", "module-002", "module-003"]);
    expect(summary.audioUrls).toHaveLength(3);
  });

  (liveSmokeEnabled ? it : it.skip)(
    "runs the direct Firestore smoke against configured Firebase",
    async () => {
      if (getApps().length === 0) initializeApp();

      const options = {
        firestore: getFirestore(),
        uid: process.env.NARRIO_PHASE2_SMOKE_UID ?? "phase2-smoke-user",
        deterministicAgents: process.env.NARRIO_PHASE2_SMOKE_REAL_AGENTS !== "1",
        fakeAudio: process.env.NARRIO_PHASE2_SMOKE_REAL_AUDIO !== "1"
      };
      const summary = await runFirestorePhase2Smoke({
        ...options,
        ...(process.env.NARRIO_PHASE2_SMOKE_UPLOAD_COVER === "1" ? { storage: getStorage() } : {})
      });

      assertPhase2SmokeReady(summary);
      expect(summary.storyId).toBeTruthy();
      expect(summary.audioUrls.length).toBeGreaterThanOrEqual(3);
    },
    120_000
  );
});
