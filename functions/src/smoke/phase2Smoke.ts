import { randomUUID } from "node:crypto";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import type { Storage } from "firebase-admin/storage";
import type { ModuleBridges, ModuleSpec, Story, TtsRequest, TtsResponse } from "@narrio/shared";
import { formatTtsSsml } from "@narrio/relay/pipeline";
import { createStoryFromJob } from "../factories/createStoryFromJob.js";
import {
  createFirestoreJourneyCardStore,
  runJourneyCardPipeline,
  type JourneyCardStore,
  type JourneyModuleRecord,
  type JourneyStoryRecord,
  type RunJourneyCardPipelineOptions
} from "../orchestrators/journeyCardPipeline.js";

export const PHASE2_SMOKE_NMD = `---
title: The Moonlit Oven
author: Narrio Smoke Test
ageRange: 5-7
defaultVoice: default
defaultPace: 1
defaultMood: cozy
synopsis: A small robot learns how ovens warm a kitchen and why patience matters.
tags: science, bedtime, robots
---

# The Warm Kitchen
{mood: cozy}

Pip the robot rolled into the kitchen after sunset. The oven door glowed like a tiny square moon, and Pip wondered how warmth could hide inside a box.

Mara set a tray of dough on the counter. "An oven works by trapping heat," she said. "The warm air moves around the food until every corner is ready."

# The Patient Timer
{mood: warm}

Pip watched the heating coils shine and fade. The oven did not hurry. It clicked softly, breathed warmth, and kept the temperature steady.

When the timer rang, the kitchen smelled like cinnamon. Pip learned that baking was not magic exactly, but it felt close when science and patience worked together.

# The First Bite
{mood: bedtime}

Mara broke one cookie in half. Steam curled up in a silver ribbon. Pip measured the heat, listened to the quiet room, and decided that some discoveries were best shared slowly.

Outside, the stars blinked over the roof. Inside, Pip saved a new instruction: when something good is warming, wait kindly.`;

export interface Phase2SmokeSummary {
  jobId: string;
  storyId: string;
  storyStatus: Story["status"] | string;
  moduleCount: number;
  readyModuleCount: number;
  renderedModuleIds: string[];
  audioUrls: string[];
}

export interface InMemoryPhase2SmokeOptions {
  moduleCount?: number;
  renderWindowSize?: number;
}

export interface FirestorePhase2SmokeOptions {
  firestore: Firestore;
  storage?: Storage;
  uid?: string;
  jobId?: string;
  nmd?: string;
  deterministicAgents?: boolean;
  fakeAudio?: boolean;
  renderWindowSize?: number;
}

export async function runInMemoryPhase2Smoke(
  options: InMemoryPhase2SmokeOptions = {}
): Promise<Phase2SmokeSummary> {
  const moduleCount = options.moduleCount ?? 5;
  const story: JourneyStoryRecord = {
    id: "story-smoke",
    uid: "user-smoke",
    status: "MODULARIZING",
    title: "The Moonlit Oven",
    synopsis: "A small robot learns how ovens warm a kitchen.",
    finalNmd: PHASE2_SMOKE_NMD,
    moduleCount: 0,
    estimatedDurationSec: 0
  };
  const store = new MemoryJourneyCardStore(story);

  await runJourneyCardPipeline({
    store,
    storyId: story.id,
    renderWindowSize: options.renderWindowSize ?? 3,
    ...deterministicPipelineOptions(moduleCount)
  });

  return summarizeStore("job-smoke", store);
}

export async function runFirestorePhase2Smoke(
  options: FirestorePhase2SmokeOptions
): Promise<Phase2SmokeSummary> {
  const uid = options.uid ?? "phase2-smoke-user";
  const jobId = options.jobId ?? `phase2-smoke-${Date.now()}-${randomUUID().slice(0, 8)}`;
  const nmd = options.nmd ?? PHASE2_SMOKE_NMD;
  const jobRef = options.firestore.collection("generationJobs").doc(jobId);

  await jobRef.set({
    uid,
    track: "generate",
    status: "DONE",
    enrichedNmd: nmd,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  });

  const storyResult = await createStoryFromJob({
    firestore: options.firestore,
    ...(options.storage ? { storage: options.storage } : {}),
    jobId
  });
  if (!storyResult.storyId) {
    throw new Error(`Smoke job ${jobId} did not create a story: ${storyResult.reason ?? "unknown reason"}.`);
  }

  const store = createFirestoreJourneyCardStore(options.firestore);
  await runJourneyCardPipeline({
    store,
    storyId: storyResult.storyId,
    renderWindowSize: options.renderWindowSize ?? 3,
    ...(options.deterministicAgents === false
      ? {}
      : deterministicPipelineOptions(5, options.fakeAudio !== false)),
    ...(options.fakeAudio === false ? {} : { renderAudio: createFakeRenderAudio() })
  });

  const storySnap = await options.firestore.collection("stories").doc(storyResult.storyId).get();
  const modulesSnap = await options.firestore
    .collection("stories")
    .doc(storyResult.storyId)
    .collection("modules")
    .orderBy("order", "asc")
    .get();
  const modules: Array<Record<string, unknown> & { id: string }> = modulesSnap.docs.map((doc) => ({
    id: doc.id,
    ...doc.data()
  }));

  return {
    jobId,
    storyId: storyResult.storyId,
    storyStatus: String(storySnap.data()?.["status"] ?? ""),
    moduleCount: modules.length,
    readyModuleCount: modules.filter((module) => module["status"] === "READY").length,
    renderedModuleIds: modules
      .filter((module) => module["audio"])
      .map((module) => String(module.id)),
    audioUrls: modules
      .map((module) => {
        const audio = module["audio"];
        return isRecord(audio) && typeof audio["url"] === "string" ? audio["url"] : "";
      })
      .filter(Boolean)
  };
}

export function assertPhase2SmokeReady(summary: Phase2SmokeSummary, expectedInitialWindow = 3): void {
  if (summary.storyStatus !== "READY") {
    throw new Error(`Expected story ${summary.storyId} to be READY, found ${summary.storyStatus}.`);
  }
  if (summary.moduleCount < expectedInitialWindow) {
    throw new Error(`Expected at least ${expectedInitialWindow} modules, found ${summary.moduleCount}.`);
  }
  if (summary.readyModuleCount < expectedInitialWindow) {
    throw new Error(`Expected at least ${expectedInitialWindow} ready modules, found ${summary.readyModuleCount}.`);
  }
  if (summary.audioUrls.length < expectedInitialWindow) {
    throw new Error(`Expected at least ${expectedInitialWindow} module audio URLs, found ${summary.audioUrls.length}.`);
  }
}

export function deterministicPipelineOptions(
  moduleCount: number,
  includeFakeRenderAudio = true
): Pick<RunJourneyCardPipelineOptions, "modularize" | "writeBridges" | "formatSsml" | "renderAudio"> {
  const options: Pick<RunJourneyCardPipelineOptions, "modularize" | "writeBridges" | "formatSsml" | "renderAudio"> = {
    modularize: async () => createSmokeModuleSpecs(moduleCount),
    writeBridges: async ({ module }) => createSmokeBridges(module.order),
    formatSsml: ({ moduleNmd, bridges }) =>
      formatTtsSsml({ moduleNmd, bridges, defaultVoice: "default" })
  };
  if (includeFakeRenderAudio) options.renderAudio = createFakeRenderAudio();
  return options;
}

export function createSmokeModuleSpecs(count: number): ModuleSpec[] {
  const paragraphs = smokeNarrationBlocks();
  return Array.from({ length: count }, (_, index) => {
    const bodyNmd = paragraphs[index % paragraphs.length] ?? `Smoke body ${index + 1}.`;
    return {
      order: index + 1,
      name: `Smoke Module ${index + 1}`,
      summary: `Smoke summary ${index + 1}`,
      mood: index % 2 === 0 ? "cozy" : "warm",
      characters: ["Pip", "Mara"],
      startNmdIndex: index,
      endNmdIndex: index + bodyNmd.length,
      bodyNmd
    };
  });
}

export function createSmokeBridges(order: number): ModuleBridges {
  return {
    intro: order === 1 ? "The kitchen is quiet and ready." : `Previously, Pip followed clue ${order - 1}.`,
    outro: `The next warm discovery waits after module ${order}.`
  };
}

export function createFakeRenderAudio(): (request: TtsRequest) => Promise<TtsResponse> {
  return async (request) => ({
    audioUrl: `https://storage.local/${request.storyId}/${request.moduleId}.mp3`,
    audioStoragePath: `audio/${request.storyId}/${request.moduleId}.mp3`,
    durationSec: 18,
    hash: `smoke-${request.moduleId}`
  });
}

class MemoryJourneyCardStore implements JourneyCardStore {
  readonly modules = new Map<string, JourneyModuleRecord>();

  constructor(private story: JourneyStoryRecord) {}

  async getStory(): Promise<JourneyStoryRecord> {
    return { ...this.story };
  }

  async listModules(): Promise<JourneyModuleRecord[]> {
    return [...this.modules.values()].sort((left, right) => left.order - right.order);
  }

  async createModule(_storyId: string, module: JourneyModuleRecord): Promise<void> {
    this.modules.set(module.id, { ...module });
  }

  async updateModule(_storyId: string, moduleId: string, patch: Partial<JourneyModuleRecord>): Promise<void> {
    const existing = this.modules.get(moduleId);
    if (!existing) throw new Error(`Missing smoke module ${moduleId}.`);
    this.modules.set(moduleId, { ...existing, ...patch });
  }

  async updateStory(_storyId: string, patch: Partial<JourneyStoryRecord>): Promise<void> {
    this.story = { ...this.story, ...patch };
  }

  snapshotStory(): JourneyStoryRecord {
    return { ...this.story };
  }
}

function summarizeStore(jobId: string, store: MemoryJourneyCardStore): Phase2SmokeSummary {
  const modules = [...store.modules.values()].sort((left, right) => left.order - right.order);
  const story = store.snapshotStory();
  return {
    jobId,
    storyId: story.id,
    storyStatus: story.status,
    moduleCount: modules.length,
    readyModuleCount: modules.filter((module) => module.status === "READY").length,
    renderedModuleIds: modules.filter((module) => module.audio).map((module) => module.id),
    audioUrls: modules.map((module) => module.audio?.url ?? "").filter(Boolean)
  };
}

function smokeNarrationBlocks(): string[] {
  return PHASE2_SMOKE_NMD
    .replace(/^---\n[\s\S]*?\n---\n?/u, "")
    .split(/\n\n/u)
    .map((block) => block.trim())
    .filter((block) => block && !block.startsWith("# ") && !/^\{[^}]*\}$/u.test(block));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
