import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import {
  DEFAULT_VOICE_PARAMS,
  type Module,
  type ModuleAudio,
  type ModuleAudioSegment,
  type ModuleBridges,
  type ModuleSpec,
  type ModuleStatus,
  type Story,
  type TtsRequest,
  type TtsResponse,
  type VoiceParams
} from "@narrio/shared";
import {
  createElevenLabsSoundEffectsClient,
  createElevenLabsTtsClient,
  formatTtsSsml,
  MAX_MODULE_NMD_CHARACTERS,
  modularizeNmd,
  planTtsRenderSegments,
  writeModuleBridges,
  type BridgeWriterInput,
  type ElevenLabsSoundEffectsClient,
  type FormatTtsSsmlInput,
  type ModularizerInput,
  type TtsRenderSegment
} from "@narrio/relay/pipeline";
import {
  renderModuleAudio,
  renderModuleAudioWithSegments,
  type RenderModuleSegmentInput
} from "../workers/renderModuleAudio.js";
import {
  DEFAULT_RENDER_WINDOW_SIZE,
  firstWindowReady,
  selectInitialRenderModules,
  selectPlaybackTriggeredRenderModules
} from "./slidingWindow.js";

const TTS_RUNTIME_PROVIDER = "elevenlabs";

export interface JourneyStoryRecord {
  id: string;
  uid: string;
  status: Story["status"];
  title: string;
  synopsis: string;
  finalNmd: string;
  finalNmdPath?: string | null;
  finalNmdBucket?: string | null;
  moduleCount: number;
  estimatedDurationSec: number;
}

export type JourneyModuleRecord = Pick<
  Module,
  | "id"
  | "storyId"
  | "order"
  | "name"
  | "summary"
  | "mood"
  | "characters"
  | "startNmdIndex"
  | "endNmdIndex"
  | "bodyNmd"
  | "bridges"
  | "ssmlScript"
  | "audio"
  | "status"
  | "voiceParams"
  | "errorMessage"
>;

export interface JourneyCardStore {
  getStory(storyId: string): Promise<JourneyStoryRecord | null>;
  listModules(storyId: string): Promise<JourneyModuleRecord[]>;
  createModule(storyId: string, module: JourneyModuleRecord): Promise<void>;
  updateModule(
    storyId: string,
    moduleId: string,
    patch: Partial<JourneyModuleRecord> & Record<string, unknown>
  ): Promise<void>;
  updateStory(storyId: string, patch: Partial<JourneyStoryRecord> & Record<string, unknown>): Promise<void>;
}

export interface RunJourneyCardPipelineOptions {
  store: JourneyCardStore;
  storyId: string;
  contentStore?: StoryContentStore;
  modularize?: (input: ModularizerInput) => Promise<ModuleSpec[]>;
  writeBridges?: (input: BridgeWriterInput) => Promise<ModuleBridges>;
  formatSsml?: (input: FormatTtsSsmlInput) => string;
  renderAudio?: (request: TtsRequest) => Promise<TtsResponse>;
  voice?: VoiceParams;
  renderWindowSize?: number;
  now?: () => Date;
  /**
   * Force the pipeline to run even when story.status is not MODULARIZING.
   * Used by the retryStoryRendering callable to re-render STALE modules on
   * an already-READY story without flipping status back and forth.
   */
  forceRender?: boolean;
}

export interface StoryContentStore {
  readText(bucket: string | null | undefined, path: string): Promise<string>;
}

export interface RunJourneyCardPipelineResult {
  storyId: string;
  status: "SKIPPED" | "MODULARIZED" | "READY";
  moduleCount: number;
  renderedCount: number;
}

export interface RenderPlaybackWindowOptions {
  store: JourneyCardStore;
  storyId: string;
  currentModuleOrder: number;
  renderAudio?: (request: TtsRequest) => Promise<TtsResponse>;
  renderWindowSize?: number;
  now?: () => Date;
}

export function createFirestoreJourneyCardStore(firestore: Firestore): JourneyCardStore {
  return {
    async getStory(storyId) {
      const snapshot = await firestore.collection("stories").doc(storyId).get();
      if (!snapshot.exists) return null;
      return normalizeStory(storyId, snapshot.data() ?? {});
    },

    async listModules(storyId) {
      const snapshot = await firestore
        .collection("stories")
        .doc(storyId)
        .collection("modules")
        .orderBy("order", "asc")
        .get();
      return snapshot.docs.map((doc) => normalizeModule(doc.id, storyId, doc.data()));
    },

    async createModule(storyId, module) {
      await firestore
        .collection("stories")
        .doc(storyId)
        .collection("modules")
        .doc(module.id)
        .set({
          ...module,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp()
        });
    },

    async updateModule(storyId, moduleId, patch) {
      await firestore
        .collection("stories")
        .doc(storyId)
        .collection("modules")
        .doc(moduleId)
        .set(
          {
            ...patch,
            updatedAt: FieldValue.serverTimestamp()
          },
          { merge: true }
        );
    },

    async updateStory(storyId, patch) {
      await firestore.collection("stories").doc(storyId).set(
        {
          ...patch,
          updatedAt: FieldValue.serverTimestamp()
        },
        { merge: true }
      );
    }
  };
}

export function createFirebaseStoryContentStore(): StoryContentStore {
  return {
    async readText(bucketName, path) {
      const bucket = bucketName ? getStorage().bucket(bucketName) : getStorage().bucket();
      const [buffer] = await bucket.file(path).download();
      return buffer.toString("utf8");
    }
  };
}

export async function runJourneyCardPipeline(
  options: RunJourneyCardPipelineOptions
): Promise<RunJourneyCardPipelineResult> {
  const story = await options.store.getStory(options.storyId);
  const finalNmd = story ? await resolveStoryNmd(story, options.contentStore) : "";
  if (!story || !finalNmd.trim()) {
    return {
      storyId: options.storyId,
      status: "SKIPPED",
      moduleCount: 0,
      renderedCount: 0
    };
  }
  if (!options.forceRender && story.status !== "MODULARIZING") {
    return {
      storyId: options.storyId,
      status: "SKIPPED",
      moduleCount: 0,
      renderedCount: 0
    };
  }

  const storyWithContent = { ...story, finalNmd };
  let modules = await options.store.listModules(options.storyId);
  if (shouldRecreateModules(finalNmd, modules)) {
    modules = await createModulesForStory(storyWithContent, options);
  }

  const renderCandidates = selectInitialRenderModules(
    modules.map((module) => ({ id: module.id, order: module.order, status: module.status })),
    options.renderWindowSize ?? DEFAULT_RENDER_WINDOW_SIZE
  );
  const renderedModules = await renderModulesById(new Set(renderCandidates.map((module) => module.id)), modules, options);
  const latestModules = mergeRenderedModules(modules, renderedModules);

  if (firstWindowReady(latestModules, options.renderWindowSize ?? DEFAULT_RENDER_WINDOW_SIZE)) {
    await options.store.updateStory(options.storyId, {
      status: "READY",
      moduleCount: latestModules.length,
      estimatedDurationSec: estimateStoryDuration(latestModules)
    });
    return {
      storyId: options.storyId,
      status: "READY",
      moduleCount: latestModules.length,
      renderedCount: renderedModules.length
    };
  }

  await options.store.updateStory(options.storyId, {
    moduleCount: latestModules.length,
    estimatedDurationSec: estimateStoryDuration(latestModules)
  });
  return {
    storyId: options.storyId,
    status: "MODULARIZED",
    moduleCount: latestModules.length,
    renderedCount: renderedModules.length
  };
}

export async function renderPlaybackWindow(
  options: RenderPlaybackWindowOptions
): Promise<{ storyId: string; renderedCount: number }> {
  const modules = await options.store.listModules(options.storyId);
  const candidates = selectPlaybackTriggeredRenderModules(
    modules.map((module) => ({ id: module.id, order: module.order, status: module.status })),
    options.currentModuleOrder,
    options.renderWindowSize ?? DEFAULT_RENDER_WINDOW_SIZE
  );
  const rendered = await renderModulesById(new Set(candidates.map((module) => module.id)), modules, options);
  return {
    storyId: options.storyId,
    renderedCount: rendered.length
  };
}

function shouldRecreateModules(nmd: string, modules: readonly JourneyModuleRecord[]): boolean {
  if (modules.length === 0) return true;
  if (modules.some((module) => module.bodyNmd.length > MAX_MODULE_NMD_CHARACTERS)) return true;

  let cursor = 0;
  for (const module of [...modules].sort((left, right) => left.order - right.order)) {
    if (module.startNmdIndex !== cursor) return true;
    if (module.endNmdIndex <= module.startNmdIndex) return true;
    if (module.endNmdIndex > nmd.length) return true;
    if (module.bodyNmd !== nmd.slice(module.startNmdIndex, module.endNmdIndex)) return true;
    cursor = module.endNmdIndex;
  }

  return cursor !== nmd.length;
}

async function resolveStoryNmd(
  story: JourneyStoryRecord,
  contentStore: StoryContentStore | undefined
): Promise<string> {
  if (story.finalNmdPath) {
    const store = contentStore ?? createFirebaseStoryContentStore();
    return store.readText(story.finalNmdBucket, story.finalNmdPath);
  }
  return story.finalNmd;
}

async function createModulesForStory(
  story: JourneyStoryRecord,
  options: RunJourneyCardPipelineOptions
): Promise<JourneyModuleRecord[]> {
  const modularize = options.modularize ?? modularizeNmd;
  const writeBridgesForModule = options.writeBridges ?? writeModuleBridges;
  const formatSsmlForModule = options.formatSsml ?? formatTtsSsml;

  const specs = await modularize({
    storyId: story.id,
    nmd: story.finalNmd
  });

  const modules: JourneyModuleRecord[] = [];
  const previousSummaries: string[] = [];
  const storyContext = [story.title, story.synopsis].filter(Boolean).join("\n\n");

  for (const spec of specs) {
    const bridges = await createModuleBridges({
      module: spec,
      previousModuleSummaries: previousSummaries,
      storyContext,
      writeBridges: writeBridgesForModule
    });
    const ssmlScript = formatSsmlForModule({
      moduleNmd: spec.bodyNmd,
      bridges,
      defaultVoice: DEFAULT_VOICE_PARAMS.voiceId
    });
    const module = buildModuleRecord(story.id, spec, bridges, ssmlScript, options.voice ?? DEFAULT_VOICE_PARAMS);
    await options.store.createModule(story.id, module);
    modules.push(module);
    previousSummaries.push(spec.summary);
  }

  await options.store.updateStory(story.id, {
    moduleCount: modules.length,
    estimatedDurationSec: estimateStoryDuration(modules)
  });

  return modules;
}

async function createModuleBridges(input: {
  module: ModuleSpec;
  previousModuleSummaries: string[];
  storyContext: string;
  writeBridges: (input: BridgeWriterInput) => Promise<ModuleBridges>;
}): Promise<ModuleBridges> {
  try {
    return await input.writeBridges({
      module: input.module,
      previousModuleSummaries: input.previousModuleSummaries,
      storyContext: input.storyContext
    });
  } catch (caught) {
    console.warn("Bridge writer failed; using deterministic fallback.", {
      moduleOrder: input.module.order,
      error: caught instanceof Error ? caught.message : String(caught)
    });
    return fallbackModuleBridges(input.module, input.previousModuleSummaries);
  }
}

function fallbackModuleBridges(module: ModuleSpec, previousModuleSummaries: readonly string[]): ModuleBridges {
  const priorSummary = previousModuleSummaries.at(-1);
  return {
    intro: priorSummary
      ? `After ${priorSummary}, ${module.name} carries the story into its next moment.`
      : `${module.name} opens with a quiet sense that something important is about to change.`,
    outro: `${module.name} settles, but ${module.summary} keeps pulling the journey forward.`
  };
}

async function renderModulesById(
  moduleIds: ReadonlySet<string>,
  modules: readonly JourneyModuleRecord[],
  options: RunJourneyCardPipelineOptions
): Promise<JourneyModuleRecord[]> {
  const candidates = modules.filter((module) => moduleIds.has(module.id));
  const rendered: JourneyModuleRecord[] = [];

  for (const module of candidates) {
    const next = await renderSingleModule(module, options);
    rendered.push(next);
  }

  return rendered;
}

async function renderSingleModule(
  module: JourneyModuleRecord,
  options: RunJourneyCardPipelineOptions
): Promise<JourneyModuleRecord> {
  if (!module.ssmlScript) {
    await options.store.updateModule(options.storyId, module.id, {
      status: "STALE",
      errorMessage: "Module has no SSML script to render."
    });
    return { ...module, status: "STALE", errorMessage: "Module has no SSML script to render." };
  }

  await options.store.updateModule(options.storyId, module.id, {
    status: "RENDERING",
    errorMessage: null
  });

  try {
    const voice = module.voiceParams ?? DEFAULT_VOICE_PARAMS;
    const request: TtsRequest = {
      ssml: module.ssmlScript,
      voice,
      storyId: options.storyId,
      moduleId: module.id
    };

    let response: TtsResponse;
    if (options.renderAudio) {
      response = await options.renderAudio(request);
    } else {
      const renderInputs = buildSegmentRenderInputs(module, voice);
      if (renderInputs && renderInputs.length > 0) {
        const ttsClient = createRuntimeTtsClient();
        const sfxClient = createRuntimeSoundEffectsClient();
        response = await renderModuleAudioWithSegments(
          {
            storyId: options.storyId,
            moduleId: module.id,
            voice,
            ssml: module.ssmlScript,
            segments: renderInputs
          },
          { client: ttsClient, sfxClient }
        );
      } else {
        response = await renderModuleAudio(request, { client: createRuntimeTtsClient() });
      }
    }
    const audio = buildModuleAudio(response, options.now?.() ?? new Date());
    await options.store.updateModule(options.storyId, module.id, {
      status: "READY",
      audio,
      errorMessage: null
    });
    return { ...module, status: "READY", audio, errorMessage: null };
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : String(caught);
    await options.store.updateModule(options.storyId, module.id, {
      status: "STALE",
      errorMessage: message
    });
    return { ...module, status: "STALE", errorMessage: message };
  }
}

function buildSegmentRenderInputs(
  module: JourneyModuleRecord,
  voice: VoiceParams
): RenderModuleSegmentInput[] | undefined {
  // SFX pipeline disabled by default. Set NARRIO_SFX_ENABLED=true to re-enable
  // separate sound-generation calls and segment stitching. While disabled,
  // bracket cues like [door creaks] flow through as inline ElevenLabs v3
  // audio tags in the single-TTS render path.
  if (process.env.NARRIO_SFX_ENABLED !== "true") return undefined;
  const bridges = module.bridges ?? { intro: "", outro: "" };
  const plan = planTtsRenderSegments({ moduleNmd: module.bodyNmd, bridges });
  if (!plan.some((segment) => segment.kind === "sfx")) return undefined;
  return planToRenderInputs(plan, voice.voiceId);
}

function planToRenderInputs(
  plan: readonly TtsRenderSegment[],
  defaultVoice: string
): RenderModuleSegmentInput[] {
  const inputs: RenderModuleSegmentInput[] = [];
  for (const segment of plan) {
    if (segment.kind === "narration") {
      const ssml = formatTtsSsml({
        moduleNmd: segment.text,
        bridges: { intro: "", outro: "" },
        defaultVoice
      });
      if (ssml === "<speak/>") continue;
      inputs.push({ kind: "narration", ssml });
    } else {
      inputs.push({ kind: "sfx", prompt: segment.prompt });
    }
  }
  return inputs;
}

function createRuntimeTtsClient() {
  if (TTS_RUNTIME_PROVIDER !== "elevenlabs") {
    throw new Error(`Unsupported TTS runtime provider: ${TTS_RUNTIME_PROVIDER}`);
  }
  return createElevenLabsTtsClient();
}

function createRuntimeSoundEffectsClient(): ElevenLabsSoundEffectsClient {
  return createElevenLabsSoundEffectsClient();
}

function buildModuleRecord(
  storyId: string,
  spec: ModuleSpec,
  bridges: ModuleBridges,
  ssmlScript: string,
  voice: VoiceParams
): JourneyModuleRecord {
  return {
    id: moduleIdForOrder(spec.order),
    storyId,
    order: spec.order,
    name: spec.name,
    summary: spec.summary,
    mood: spec.mood,
    characters: spec.characters,
    startNmdIndex: spec.startNmdIndex,
    endNmdIndex: spec.endNmdIndex,
    bodyNmd: spec.bodyNmd,
    bridges,
    ssmlScript,
    audio: null,
    status: "PENDING",
    voiceParams: voice,
    errorMessage: null
  };
}

function buildModuleAudio(response: TtsResponse, renderedAt: Date): ModuleAudio {
  const segments: ModuleAudioSegment[] | undefined = response.segments?.map((segment) => ({
    kind: segment.kind,
    url: segment.audioUrl,
    storagePath: segment.audioStoragePath,
    durationSec: segment.durationSec,
    ...(segment.prompt ? { prompt: segment.prompt } : {})
  }));

  return {
    url: response.audioUrl,
    storagePath: response.audioStoragePath,
    hash: response.hash,
    durationSec: response.durationSec,
    renderedAt,
    ...(segments && segments.length > 0 ? { segments } : {}),
    ...(response.wordTimings ? { wordTimings: response.wordTimings } : {}),
    ...(response.sentenceTimings ? { sentenceTimings: response.sentenceTimings } : {})
  };
}

function mergeRenderedModules(
  modules: readonly JourneyModuleRecord[],
  renderedModules: readonly JourneyModuleRecord[]
): JourneyModuleRecord[] {
  const renderedById = new Map(renderedModules.map((module) => [module.id, module]));
  return modules.map((module) => renderedById.get(module.id) ?? module);
}

function estimateStoryDuration(modules: readonly JourneyModuleRecord[]): number {
  const renderedDuration = modules.reduce((total, module) => total + (module.audio?.durationSec ?? 0), 0);
  if (renderedDuration > 0) return Math.ceil(renderedDuration);

  const words = modules
    .flatMap((module) => module.bodyNmd.split(/\s+/u))
    .filter(Boolean).length;
  return Math.max(30, Math.ceil((words / 150) * 60));
}

function moduleIdForOrder(order: number): string {
  return `module-${String(order).padStart(3, "0")}`;
}

function normalizeStory(id: string, data: Record<string, unknown>): JourneyStoryRecord {
  return {
    id,
    uid: String(data["uid"] ?? ""),
    status: normalizeStoryStatus(data["status"]),
    title: String(data["title"] ?? "Untitled Story"),
    synopsis: String(data["synopsis"] ?? ""),
    finalNmd: String(data["finalNmd"] ?? data["enrichedNmd"] ?? data["finalNmdPreview"] ?? ""),
    finalNmdPath: typeof data["finalNmdPath"] === "string" ? data["finalNmdPath"] : null,
    finalNmdBucket: typeof data["finalNmdBucket"] === "string" ? data["finalNmdBucket"] : null,
    moduleCount: readNumber(data["moduleCount"]),
    estimatedDurationSec: readNumber(data["estimatedDurationSec"] ?? data["estimatedDurationSeconds"])
  };
}

function normalizeModule(id: string, storyId: string, data: Record<string, unknown>): JourneyModuleRecord {
  return {
    id,
    storyId,
    order: readNumber(data["order"]),
    name: String(data["name"] ?? `Module ${readNumber(data["order"])}`),
    summary: String(data["summary"] ?? ""),
    mood: data["mood"] === "cozy" ? "cozy" : "neutral",
    characters: Array.isArray(data["characters"])
      ? data["characters"].filter((value): value is string => typeof value === "string")
      : [],
    startNmdIndex: readNumber(data["startNmdIndex"]),
    endNmdIndex: readNumber(data["endNmdIndex"]),
    bodyNmd: String(data["bodyNmd"] ?? ""),
    bridges: isModuleBridges(data["bridges"]) ? data["bridges"] : null,
    ssmlScript: typeof data["ssmlScript"] === "string" ? data["ssmlScript"] : null,
    audio: isModuleAudio(data["audio"]) ? data["audio"] : null,
    status: normalizeModuleStatus(data["status"]),
    voiceParams: isVoiceParams(data["voiceParams"]) ? data["voiceParams"] : null,
    errorMessage: typeof data["errorMessage"] === "string" ? data["errorMessage"] : null
  };
}

function normalizeStoryStatus(value: unknown): Story["status"] {
  if (value === "DRAFT" || value === "MODULARIZING" || value === "READY" || value === "FAILED" || value === "ARCHIVED") {
    return value;
  }
  return "DRAFT";
}

function normalizeModuleStatus(value: unknown): ModuleStatus {
  if (value === "PENDING" || value === "RENDERING" || value === "READY" || value === "STALE" || value === "FAILED") {
    return value;
  }
  return "PENDING";
}

function readNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function isModuleBridges(value: unknown): value is ModuleBridges {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { intro?: unknown }).intro === "string" &&
    typeof (value as { outro?: unknown }).outro === "string"
  );
}

function isModuleAudio(value: unknown): value is ModuleAudio {
  if (
    typeof value !== "object" ||
    value === null ||
    typeof (value as { url?: unknown }).url !== "string" ||
    typeof (value as { storagePath?: unknown }).storagePath !== "string" ||
    typeof (value as { hash?: unknown }).hash !== "string" ||
    typeof (value as { durationSec?: unknown }).durationSec !== "number"
  ) {
    return false;
  }
  const segments = (value as { segments?: unknown }).segments;
  if (segments === undefined) return true;
  if (!Array.isArray(segments)) return false;
  return segments.every(isModuleAudioSegment);
}

function isModuleAudioSegment(value: unknown): value is ModuleAudioSegment {
  if (typeof value !== "object" || value === null) return false;
  const segment = value as Record<string, unknown>;
  return (
    (segment["kind"] === "narration" || segment["kind"] === "sfx") &&
    typeof segment["url"] === "string" &&
    typeof segment["storagePath"] === "string" &&
    typeof segment["durationSec"] === "number" &&
    (segment["prompt"] === undefined || typeof segment["prompt"] === "string")
  );
}

function isVoiceParams(value: unknown): value is VoiceParams {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { voiceId?: unknown }).voiceId === "string" &&
    typeof (value as { paceMultiplier?: unknown }).paceMultiplier === "number"
  );
}
