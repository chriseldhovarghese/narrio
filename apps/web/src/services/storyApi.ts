import type {
  Module,
  ModuleAudio,
  ModuleAudioSegment,
  ModuleBridges,
  ModuleStatus,
  RealtimeOrbState,
  VoiceParams,
  VoiceStyle,
  WordTiming,
  SentenceTiming,
  TimestampLike
} from "@narrio/shared";
import {
  collection,
  doc,
  addDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  type QueryDocumentSnapshot,
  type Unsubscribe
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { ensureAnonymousUser, getFirebase } from "./firebase.js";
import { storyFromDocumentData, type LibraryStory } from "./libraryApi.js";

export interface RetryStoryRenderingResult {
  storyId: string;
  status: "SKIPPED" | "MODULARIZED" | "READY";
  moduleCount: number;
  renderedCount: number;
}

export async function retryStoryRendering(storyId: string): Promise<RetryStoryRenderingResult> {
  await ensureAnonymousUser();
  const { functions } = getFirebase();
  const callable = httpsCallable<{ storyId: string }, RetryStoryRenderingResult>(
    functions,
    "retryStoryRendering"
  );
  const result = await callable({ storyId });
  return result.data;
}

export async function recordModuleProgressEvent(input: {
  storyId: string;
  moduleId: string;
  currentModuleOrder: number;
  positionSec: number;
  orbState?: RealtimeOrbState;
}): Promise<void> {
  await ensureAnonymousUser();
  const { firestore } = getFirebase();
  await addDoc(collection(firestore, "stories", input.storyId, "progressEvents"), {
    moduleId: input.moduleId,
    currentModuleOrder: input.currentModuleOrder,
    positionSec: input.positionSec,
    ...(input.orbState ? { orbState: input.orbState } : {}),
    createdAt: serverTimestamp()
  });
}

export type JourneyStory = LibraryStory;
export type JourneyModule = Module;

export interface StoryJourneySubscriptionHandlers {
  onStory: (story: JourneyStory | null) => void;
  onModules: (modules: JourneyModule[]) => void;
  onError: (error: Error) => void;
}

const MODULE_STATUSES = new Set<ModuleStatus>([
  "PENDING",
  "RENDERING",
  "READY",
  "STALE",
  "FAILED"
]);

const VOICE_STYLES = new Set<VoiceStyle>([
  "neutral",
  "dramatic",
  "calm",
  "playful",
  "ominous",
  "warm",
  "whispered"
]);

export async function subscribeToStoryJourney(
  storyId: string,
  handlers: StoryJourneySubscriptionHandlers
): Promise<Unsubscribe> {
  await ensureAnonymousUser();
  const { firestore } = getFirebase();
  let modulesUnsubscribe: Unsubscribe | null = null;

  const unsubscribeStory = onSnapshot(
    doc(firestore, "stories", storyId),
    (snapshot) => {
      if (!snapshot.exists()) {
        modulesUnsubscribe?.();
        modulesUnsubscribe = null;
        handlers.onStory(null);
        handlers.onModules([]);
        return;
      }

      handlers.onStory(storyFromDocumentData(snapshot.id, snapshot.data() as Record<string, unknown>));

      if (!modulesUnsubscribe) {
        const modulesQuery = query(
          collection(firestore, "stories", storyId, "modules"),
          orderBy("order", "asc")
        );
        modulesUnsubscribe = onSnapshot(
          modulesQuery,
          (modulesSnapshot) => {
            handlers.onModules(modulesSnapshot.docs.map((moduleSnap) => fromModuleDocument(storyId, moduleSnap)));
          },
          (error) => {
            handlers.onError(error instanceof Error ? error : new Error(String(error)));
          }
        );
      }
    },
    (error) => {
      handlers.onError(error instanceof Error ? error : new Error(String(error)));
    }
  );

  return () => {
    unsubscribeStory();
    modulesUnsubscribe?.();
  };
}

function fromModuleDocument(storyId: string, docSnap: QueryDocumentSnapshot): JourneyModule {
  const data = docSnap.data() as Record<string, unknown>;
  return {
    id: docSnap.id,
    storyId,
    order: numberValue(data["order"]),
    name: stringValue(data["name"], `Module ${numberValue(data["order"]) || ""}`.trim()),
    summary: stringValue(data["summary"]),
    mood: moodValue(data["mood"]),
    characters: stringArray(data["characters"]),
    startNmdIndex: numberValue(data["startNmdIndex"]),
    endNmdIndex: numberValue(data["endNmdIndex"]),
    bodyNmd: stringValue(data["bodyNmd"]),
    bridges: moduleBridgesValue(data["bridges"]),
    ssmlScript: nullableString(data["ssmlScript"]),
    audio: moduleAudioValue(data["audio"]),
    status: moduleStatusValue(data["status"]),
    voiceParams: voiceParamsValue(data["voiceParams"]),
    errorMessage: nullableString(data["errorMessage"]),
    createdAt: timestampValue(data["createdAt"]) ?? new Date(0),
    updatedAt: timestampValue(data["updatedAt"]) ?? new Date(0)
  };
}

function moduleStatusValue(value: unknown): ModuleStatus {
  return MODULE_STATUSES.has(value as ModuleStatus) ? (value as ModuleStatus) : "PENDING";
}

function moduleBridgesValue(value: unknown): ModuleBridges | null {
  if (typeof value !== "object" || value === null) return null;
  const bridge = value as Record<string, unknown>;
  if (typeof bridge["intro"] !== "string" || typeof bridge["outro"] !== "string") return null;
  return {
    intro: bridge["intro"],
    outro: bridge["outro"]
  };
}

function moduleAudioValue(value: unknown): ModuleAudio | null {
  if (typeof value !== "object" || value === null) return null;
  const audio = value as Record<string, unknown>;
  const url = nullableString(audio["url"]);
  const storagePath = nullableString(audio["storagePath"]);
  const hash = nullableString(audio["hash"]);
  const durationSec = numberValue(audio["durationSec"]);
  if (!url || !storagePath || !hash) return null;
  const wordTimings = wordTimingsValue(audio["wordTimings"]);
  const sentenceTimings = sentenceTimingsValue(audio["sentenceTimings"]);
  const segments = moduleAudioSegmentsValue(audio["segments"]);

  return {
    url,
    storagePath,
    hash,
    durationSec,
    renderedAt: timestampValue(audio["renderedAt"]) ?? new Date(0),
    ...(segments ? { segments } : {}),
    ...(wordTimings ? { wordTimings } : {}),
    ...(sentenceTimings ? { sentenceTimings } : {})
  };
}

function moduleAudioSegmentsValue(value: unknown): ModuleAudioSegment[] | null {
  if (!Array.isArray(value)) return null;
  const segments: ModuleAudioSegment[] = [];
  for (const entry of value) {
    if (typeof entry !== "object" || entry === null) continue;
    const segment = entry as Record<string, unknown>;
    const kind = segment["kind"];
    if (kind !== "narration" && kind !== "sfx") continue;
    const url = nullableString(segment["url"]);
    const storagePath = nullableString(segment["storagePath"]);
    if (!url || !storagePath) continue;
    const durationSecValue = segment["durationSec"];
    const durationSec = typeof durationSecValue === "number" && Number.isFinite(durationSecValue)
      ? durationSecValue
      : 0;
    const prompt = typeof segment["prompt"] === "string" ? segment["prompt"] : undefined;
    segments.push({
      kind,
      url,
      storagePath,
      durationSec,
      ...(prompt ? { prompt } : {})
    });
  }
  return segments.length > 0 ? segments : null;
}

function wordTimingsValue(value: unknown): WordTiming[] | null {
  if (!Array.isArray(value)) return null;
  const timings = value.filter((item): item is WordTiming => {
    if (typeof item !== "object" || item === null) return false;
    const timing = item as Record<string, unknown>;
    return (
      typeof timing["word"] === "string" &&
      typeof timing["startSec"] === "number" &&
      typeof timing["endSec"] === "number"
    );
  });
  return timings.length > 0 ? timings : null;
}

function sentenceTimingsValue(value: unknown): SentenceTiming[] | null {
  if (!Array.isArray(value)) return null;
  const timings = value.filter((item): item is SentenceTiming => {
    if (typeof item !== "object" || item === null) return false;
    const timing = item as Record<string, unknown>;
    return (
      typeof timing["text"] === "string" &&
      typeof timing["startSec"] === "number" &&
      typeof timing["endSec"] === "number" &&
      typeof timing["wordCount"] === "number"
    );
  });
  return timings.length > 0 ? timings : null;
}

function voiceParamsValue(value: unknown): VoiceParams | null {
  if (typeof value !== "object" || value === null) return null;
  const voice = value as Record<string, unknown>;
  if (typeof voice["voiceId"] !== "string" || typeof voice["paceMultiplier"] !== "number") return null;
  const style = VOICE_STYLES.has(voice["style"] as VoiceStyle) ? (voice["style"] as VoiceStyle) : undefined;
  return {
    voiceId: voice["voiceId"],
    paceMultiplier: voice["paceMultiplier"],
    ...(style ? { style } : {}),
    ...(typeof voice["pitchShiftSemitones"] === "number"
      ? { pitchShiftSemitones: voice["pitchShiftSemitones"] }
      : {})
  };
}

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

function nullableString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function stringValue(value: unknown, fallback = ""): string {
  return typeof value === "string" && value.trim().length > 0 ? value : fallback;
}

function numberValue(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function moodValue(value: unknown): JourneyModule["mood"] {
  if (
    value === "cozy" ||
    value === "dramatic" ||
    value === "whispered" ||
    value === "bedtime" ||
    value === "playful" ||
    value === "ominous" ||
    value === "warm" ||
    value === "calm"
  ) {
    return value;
  }
  return "neutral";
}

function timestampValue(value: unknown): TimestampLike | null {
  if (value instanceof Date) return value;
  if (hasToDate(value)) return value.toDate();
  if (hasSeconds(value)) {
    return {
      seconds: value.seconds,
      nanoseconds: typeof value.nanoseconds === "number" ? value.nanoseconds : 0
    };
  }
  return null;
}

function hasToDate(value: unknown): value is { toDate: () => Date } {
  return typeof value === "object" && value !== null && typeof (value as { toDate?: unknown }).toDate === "function";
}

function hasSeconds(value: unknown): value is { seconds: number; nanoseconds?: number } {
  return typeof value === "object" && value !== null && typeof (value as { seconds?: unknown }).seconds === "number";
}
