import { describe, expect, it, vi } from "vitest";
import type { ModuleBridges, ModuleSpec, Story, TtsRequest } from "@narrio/shared";
import {
  renderPlaybackWindow,
  runJourneyCardPipeline,
  type JourneyCardStore,
  type JourneyModuleRecord,
  type JourneyStoryRecord
} from "./journeyCardPipeline.js";

class MemoryJourneyCardStore implements JourneyCardStore {
  modules = new Map<string, JourneyModuleRecord>();
  storyUpdates: Array<Record<string, unknown>> = [];
  moduleUpdates: Array<{ moduleId: string; patch: Record<string, unknown> }> = [];

  constructor(public story: JourneyStoryRecord | null) {}

  async getStory(): Promise<JourneyStoryRecord | null> {
    return this.story ? { ...this.story } : null;
  }

  async listModules(): Promise<JourneyModuleRecord[]> {
    return [...this.modules.values()].sort((left, right) => left.order - right.order);
  }

  async createModule(_storyId: string, module: JourneyModuleRecord): Promise<void> {
    this.modules.set(module.id, { ...module });
  }

  async updateModule(_storyId: string, moduleId: string, patch: Partial<JourneyModuleRecord>): Promise<void> {
    const existing = this.modules.get(moduleId);
    if (!existing) throw new Error(`Missing module ${moduleId}`);
    this.modules.set(moduleId, { ...existing, ...patch });
    this.moduleUpdates.push({ moduleId, patch });
  }

  async updateStory(_storyId: string, patch: Partial<JourneyStoryRecord>): Promise<void> {
    if (!this.story) throw new Error("Missing story");
    this.story = { ...this.story, ...patch };
    this.storyUpdates.push(patch);
  }
}

const story: JourneyStoryRecord = {
  id: "story-1",
  uid: "user-1",
  status: "MODULARIZING",
  title: "The Test Story",
  synopsis: "A compact test story.",
  finalNmd: "alpha beta gamma delta",
  moduleCount: 0,
  estimatedDurationSec: 0
};

describe("runJourneyCardPipeline", () => {
  it("creates modules, renders the first three, and marks the story ready", async () => {
    const store = new MemoryJourneyCardStore(story);
    const renderAudio = vi.fn(async (request: TtsRequest) => ({
      audioUrl: `https://audio.test/${request.moduleId}.mp3`,
      audioStoragePath: `audio/${request.storyId}/${request.moduleId}.mp3`,
      durationSec: 12,
      hash: `hash-${request.moduleId}`
    }));

    const result = await runJourneyCardPipeline({
      store,
      storyId: story.id,
      modularize: async () => makeSpecs(5),
      writeBridges: async ({ module }) => makeBridges(module.order),
      formatSsml: ({ moduleNmd, bridges }) => `<speak>${bridges.intro} ${moduleNmd} ${bridges.outro}</speak>`,
      renderAudio,
      now: () => new Date("2026-05-21T00:00:00.000Z")
    });

    expect(result.status).toBe("READY");
    expect(result.moduleCount).toBe(5);
    expect(result.renderedCount).toBe(3);
    expect(store.story?.status).toBe("READY");
    expect(renderAudio).toHaveBeenCalledTimes(3);

    const modules = await store.listModules();
    expect(modules).toHaveLength(5);
    expect(modules.slice(0, 3).every((module) => module.status === "READY")).toBe(true);
    expect(modules[3]?.status).toBe("PENDING");
    expect(modules[0]?.audio?.url).toBe("https://audio.test/module-001.mp3");
  });

  it("skips stories that are not modularizing", async () => {
    const store = new MemoryJourneyCardStore({ ...story, status: "READY" as Story["status"] });
    const result = await runJourneyCardPipeline({ store, storyId: story.id });

    expect(result.status).toBe("SKIPPED");
    expect(store.modules.size).toBe(0);
  });

  it("forceRender runs against a READY story and re-renders STALE modules", async () => {
    const finalNmd = "alpha beta gamma";
    const readyStory: JourneyStoryRecord = { ...story, status: "READY", finalNmd };
    const store = new MemoryJourneyCardStore(readyStory);

    // Three modules that contiguously cover finalNmd so shouldRecreateModules
    // returns false. The first two are STALE (eg. from an ElevenLabs 429);
    // we expect forceRender to re-render them on the next pass.
    const segments: Array<[number, number]> = [
      [0, 6],
      [6, 11],
      [11, 16]
    ];
    segments.forEach(([startIdx, endIdx], index) => {
      const order = index + 1;
      const id = `module-${String(order).padStart(3, "0")}`;
      const isStale = order < 3;
      store.modules.set(id, {
        id,
        storyId: readyStory.id,
        order,
        name: `Module ${order}`,
        summary: `Summary ${order}`,
        mood: "cozy",
        characters: ["Pip"],
        startNmdIndex: startIdx,
        endNmdIndex: endIdx,
        bodyNmd: finalNmd.slice(startIdx, endIdx),
        bridges: makeBridges(order),
        ssmlScript: `<speak>${finalNmd.slice(startIdx, endIdx)}</speak>`,
        audio: isStale
          ? null
          : {
              url: `https://audio.test/${id}.mp3`,
              storagePath: `audio/${readyStory.id}/${id}.mp3`,
              hash: `hash-${id}`,
              durationSec: 12,
              renderedAt: new Date("2026-05-21T00:00:00.000Z")
            },
        status: isStale ? "STALE" : "READY",
        voiceParams: null,
        errorMessage: isStale ? "ElevenLabs 429 concurrent_limit_exceeded" : null
      });
    });

    const renderAudio = vi.fn(async (request: TtsRequest) => ({
      audioUrl: `https://audio.test/${request.moduleId}.mp3`,
      audioStoragePath: `audio/${request.storyId}/${request.moduleId}.mp3`,
      durationSec: 12,
      hash: `hash-${request.moduleId}`
    }));

    const result = await runJourneyCardPipeline({
      store,
      storyId: readyStory.id,
      forceRender: true,
      renderAudio
    });

    // Only the two STALE modules should re-render; the READY one is left alone.
    expect(result.renderedCount).toBe(2);
    expect(result.status).toBe("READY");
    expect(renderAudio).toHaveBeenCalledTimes(2);
    expect(store.modules.get("module-001")?.status).toBe("READY");
    expect(store.modules.get("module-002")?.status).toBe("READY");
    expect(store.modules.get("module-003")?.status).toBe("READY");
  });

  it("forceRender still skips when finalNmd is empty", async () => {
    const empty = new MemoryJourneyCardStore({ ...story, status: "READY", finalNmd: "" });
    const result = await runJourneyCardPipeline({ store: empty, storyId: story.id, forceRender: true });
    expect(result.status).toBe("SKIPPED");
  });

  it("replaces oversized existing modules before rendering", async () => {
    const store = new MemoryJourneyCardStore(story);
    store.modules.set("module-001", {
      ...makeExistingModules(1)[0]!,
      bodyNmd: "word ".repeat(1_200),
      ssmlScript: `<speak>${"word ".repeat(1_200)}</speak>`,
      status: "STALE",
      errorMessage: "Text exceeded 5000 characters."
    });

    const result = await runJourneyCardPipeline({
      store,
      storyId: story.id,
      modularize: async () => makeSpecs(2),
      writeBridges: async ({ module }) => makeBridges(module.order),
      formatSsml: ({ moduleNmd, bridges }) => `<speak>${bridges.intro} ${moduleNmd} ${bridges.outro}</speak>`,
      renderAudio: async (request) => ({
        audioUrl: `https://audio.test/${request.moduleId}.mp3`,
        audioStoragePath: `audio/${request.storyId}/${request.moduleId}.mp3`,
        durationSec: 12,
        hash: `hash-${request.moduleId}`
      })
    });

    expect(result.moduleCount).toBe(2);
    expect(store.modules.get("module-001")?.bodyNmd).toBe("body 1");
    expect(store.modules.get("module-002")?.bodyNmd).toBe("body 2");
  });

  it("replaces partial existing modules before rendering", async () => {
    const store = new MemoryJourneyCardStore(story);
    store.modules.set("module-001", {
      ...makeExistingModules(1)[0]!,
      startNmdIndex: 0,
      endNmdIndex: 5,
      bodyNmd: story.finalNmd.slice(0, 5),
      ssmlScript: `<speak>${story.finalNmd.slice(0, 5)}</speak>`,
      status: "READY"
    });

    const result = await runJourneyCardPipeline({
      store,
      storyId: story.id,
      modularize: async () => makeSpecs(2),
      writeBridges: async ({ module }) => makeBridges(module.order),
      formatSsml: ({ moduleNmd, bridges }) => `<speak>${bridges.intro} ${moduleNmd} ${bridges.outro}</speak>`,
      renderAudio: async (request) => ({
        audioUrl: `https://audio.test/${request.moduleId}.mp3`,
        audioStoragePath: `audio/${request.storyId}/${request.moduleId}.mp3`,
        durationSec: 12,
        hash: `hash-${request.moduleId}`
      })
    });

    expect(result.moduleCount).toBe(2);
    expect(store.modules.get("module-001")?.bodyNmd).toBe("body 1");
    expect(store.modules.get("module-002")?.bodyNmd).toBe("body 2");
  });

  it("falls back to deterministic bridges when bridge writing fails", async () => {
    const store = new MemoryJourneyCardStore(story);

    const result = await runJourneyCardPipeline({
      store,
      storyId: story.id,
      modularize: async () => makeSpecs(2),
      writeBridges: async () => {
        throw new Error("Later module intro did not reference prior-module context.");
      },
      formatSsml: ({ moduleNmd, bridges }) => `<speak>${bridges.intro} ${moduleNmd} ${bridges.outro}</speak>`,
      renderAudio: async (request) => ({
        audioUrl: `https://audio.test/${request.moduleId}.mp3`,
        audioStoragePath: `audio/${request.storyId}/${request.moduleId}.mp3`,
        durationSec: 12,
        hash: `hash-${request.moduleId}`
      })
    });

    expect(result.moduleCount).toBe(2);
    expect(result.status).toBe("READY");
    expect(store.modules.get("module-001")?.bridges?.intro).toContain("Module 1 opens");
    expect(store.modules.get("module-002")?.bridges?.intro).toContain("After Summary 1");
    expect(store.modules.get("module-002")?.ssmlScript).toContain("After Summary 1");
  });

  it("renders selected modules sequentially to respect provider concurrency caps", async () => {
    const store = new MemoryJourneyCardStore(story);
    let activeRenders = 0;
    let maxActiveRenders = 0;

    const result = await runJourneyCardPipeline({
      store,
      storyId: story.id,
      modularize: async () => makeSpecs(4),
      writeBridges: async ({ module }) => makeBridges(module.order),
      formatSsml: ({ moduleNmd, bridges }) => `<speak>${bridges.intro} ${moduleNmd} ${bridges.outro}</speak>`,
      renderAudio: async (request) => {
        activeRenders += 1;
        maxActiveRenders = Math.max(maxActiveRenders, activeRenders);
        await delay(5);
        activeRenders -= 1;
        return {
          audioUrl: `https://audio.test/${request.moduleId}.mp3`,
          audioStoragePath: `audio/${request.storyId}/${request.moduleId}.mp3`,
          durationSec: 12,
          hash: `hash-${request.moduleId}`
        };
      }
    });

    expect(result.renderedCount).toBe(3);
    expect(maxActiveRenders).toBe(1);
  });
});

describe("renderPlaybackWindow", () => {
  it("renders the next playback window lazily", async () => {
    const store = new MemoryJourneyCardStore({ ...story, status: "READY" });
    for (const module of makeExistingModules(5)) store.modules.set(module.id, module);

    const result = await renderPlaybackWindow({
      store,
      storyId: story.id,
      currentModuleOrder: 2,
      renderAudio: async (request) => ({
        audioUrl: `https://audio.test/${request.moduleId}.mp3`,
        audioStoragePath: `audio/${request.storyId}/${request.moduleId}.mp3`,
        durationSec: 15,
        hash: `hash-${request.moduleId}`
      })
    });

    expect(result.renderedCount).toBe(2);
    expect(store.modules.get("module-004")?.status).toBe("READY");
    expect(store.modules.get("module-005")?.status).toBe("READY");
  });
});

function makeSpecs(count: number): ModuleSpec[] {
  return Array.from({ length: count }, (_, index) => ({
    order: index + 1,
    name: `Module ${index + 1}`,
    summary: `Summary ${index + 1}`,
    mood: "cozy",
    characters: ["Pip"],
    startNmdIndex: index,
    endNmdIndex: index + 1,
    bodyNmd: `body ${index + 1}`
  }));
}

function makeBridges(order: number): ModuleBridges {
  return {
    intro: `Intro for module ${order}`,
    outro: `Outro for module ${order}`
  };
}

function makeExistingModules(count: number): JourneyModuleRecord[] {
  return makeSpecs(count).map((spec) => ({
    id: `module-${String(spec.order).padStart(3, "0")}`,
    storyId: story.id,
    order: spec.order,
    name: spec.name,
    summary: spec.summary,
    mood: spec.mood,
    characters: spec.characters,
    startNmdIndex: spec.startNmdIndex,
    endNmdIndex: spec.endNmdIndex,
    bodyNmd: spec.bodyNmd,
    bridges: makeBridges(spec.order),
    ssmlScript: `<speak>${spec.bodyNmd}</speak>`,
    audio:
      spec.order <= 3
        ? {
            url: `https://audio.test/module-${spec.order}.mp3`,
            storagePath: `audio/story-1/module-${spec.order}.mp3`,
            hash: `hash-${spec.order}`,
            durationSec: 12,
            renderedAt: new Date("2026-05-21T00:00:00.000Z")
          }
        : null,
    status: spec.order <= 3 ? "READY" : "PENDING",
    voiceParams: null,
    errorMessage: null
  }));
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
