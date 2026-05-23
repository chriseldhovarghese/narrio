import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { ModuleAudioSegment, RealtimeOrbState } from "@narrio/shared";
import type { JourneyModule, JourneyStory } from "../services/storyApi.js";
import { recordModuleProgressEvent } from "../services/storyApi.js";

export interface TranscriptSegment {
  id: string;
  text: string;
  startSec: number;
  endSec: number;
}

export interface UseModulePlaybackInput {
  story: JourneyStory;
  module: JourneyModule;
}

export interface UseModulePlaybackResult {
  audioRef: RefObject<HTMLAudioElement | null>;
  audioSrc: string;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  playbackRate: number;
  orbState: RealtimeOrbState;
  transcript: TranscriptSegment[];
  activeTranscriptId: string | null;
  canPlay: boolean;
  errorMessage: string | null;
  playPause: () => Promise<void>;
  seekTo: (timeSec: number) => void;
  setPlaybackRate: (rate: number) => void;
  onLoadedMetadata: () => void;
  onTimeUpdate: () => void;
  onEnded: () => void;
  onAudioError: () => void;
}

interface PlaybackSegment {
  url: string;
  durationSec: number;
  startOffsetSec: number;
}

export function useModulePlayback(input: UseModulePlaybackInput): UseModulePlaybackResult {
  const { story, module } = input;
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const progressEventKey = useRef<string | null>(null);
  const [segmentIndex, setSegmentIndex] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(module.audio?.durationSec ?? 0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRateState, setPlaybackRateState] = useState(module.voiceParams?.paceMultiplier ?? 1);
  const [orbState, setOrbState] = useState<RealtimeOrbState>(module.audio ? "idle" : "error");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const playbackSegments = useMemo(() => buildPlaybackSegments(module.audio?.segments, module.audio?.url, module.audio?.durationSec),
    [module.audio?.durationSec, module.audio?.segments, module.audio?.url]
  );
  const isMultiSegment = playbackSegments.length > 1;
  const audioSrc = playbackSegments[Math.min(segmentIndex, playbackSegments.length - 1)]?.url ?? "";

  useEffect(() => {
    setSegmentIndex(0);
    setCurrentTime(0);
    setDuration(module.audio?.durationSec ?? 0);
    setIsPlaying(false);
    setOrbState(module.audio ? "idle" : "error");
    setErrorMessage(module.audio ? null : module.errorMessage ?? "Module audio is not ready.");
    progressEventKey.current = null;
  }, [module.audio, module.errorMessage, module.id]);

  useEffect(() => {
    const key = `${story.id}:${module.id}:${module.order}`;
    if (!module.audio || progressEventKey.current === key) return;
    progressEventKey.current = key;
    void recordModuleProgressEvent({
      storyId: story.id,
      moduleId: module.id,
      currentModuleOrder: module.order,
      positionSec: 0,
      orbState: "idle"
    }).catch(() => {
      progressEventKey.current = null;
    });
  }, [module.audio, module.id, module.order, story.id]);

  const transcript = useMemo(() => buildTranscript(module, duration), [duration, module]);
  const activeTranscriptId = useMemo(() => {
    const active = transcript.find((segment) => currentTime >= segment.startSec && currentTime < segment.endSec);
    return active?.id ?? transcript.at(-1)?.id ?? null;
  }, [currentTime, transcript]);

  const seekTo = useCallback((timeSec: number) => {
    if (playbackSegments.length === 0) return;
    const totalDuration = duration || module.audio?.durationSec || 0;
    const next = clamp(timeSec, 0, totalDuration);
    const target = findSegmentForTime(playbackSegments, next);
    const element = audioRef.current;
    if (target.index !== segmentIndex) {
      setSegmentIndex(target.index);
      // src will swap on re-render; advance time after the new src loads
      if (element) {
        const handler = () => {
          element.currentTime = target.offsetWithinSegment;
          element.removeEventListener("loadedmetadata", handler);
          if (isPlaying) void element.play().catch(() => undefined);
        };
        element.addEventListener("loadedmetadata", handler);
      }
    } else if (element) {
      element.currentTime = target.offsetWithinSegment;
    }
    setCurrentTime(next);
    setOrbState(isPlaying ? "narrating" : "idle");
  }, [duration, isPlaying, module.audio?.durationSec, playbackSegments, segmentIndex]);

  const setPlaybackRate = useCallback((rate: number) => {
    const next = clamp(rate, 0.7, 1.5);
    setPlaybackRateState(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  }, []);

  const playPause = useCallback(async () => {
    const element = audioRef.current;
    if (!element || !module.audio) return;
    if (isPlaying) {
      element.pause();
      setIsPlaying(false);
      setOrbState("listening");
      return;
    }
    try {
      setErrorMessage(null);
      element.playbackRate = playbackRateState;
      await element.play();
      setIsPlaying(true);
      setOrbState("narrating");
    } catch (caught) {
      setIsPlaying(false);
      setOrbState("error");
      setErrorMessage(caught instanceof Error ? caught.message : String(caught));
    }
  }, [isPlaying, module.audio, playbackRateState]);

  const onLoadedMetadata = useCallback(() => {
    const manifestDuration = module.audio?.durationSec;
    if (manifestDuration && Number.isFinite(manifestDuration)) {
      setDuration(manifestDuration);
      return;
    }
    const mediaDuration = audioRef.current?.duration;
    if (mediaDuration && Number.isFinite(mediaDuration)) {
      setDuration(mediaDuration);
    }
  }, [module.audio?.durationSec]);

  const onTimeUpdate = useCallback(() => {
    const element = audioRef.current;
    if (!element) return;
    const segment = playbackSegments[segmentIndex];
    const base = segment?.startOffsetSec ?? 0;
    setCurrentTime(base + element.currentTime);
  }, [playbackSegments, segmentIndex]);

  const onEnded = useCallback(() => {
    if (isMultiSegment && segmentIndex < playbackSegments.length - 1) {
      const nextIndex = segmentIndex + 1;
      const element = audioRef.current;
      setSegmentIndex(nextIndex);
      if (element && isPlaying) {
        const handler = () => {
          element.currentTime = 0;
          element.removeEventListener("loadedmetadata", handler);
          void element.play().catch(() => undefined);
        };
        element.addEventListener("loadedmetadata", handler);
      }
      return;
    }
    setIsPlaying(false);
    setOrbState("listening");
  }, [isMultiSegment, isPlaying, playbackSegments.length, segmentIndex]);

  const onAudioError = useCallback(() => {
    setIsPlaying(false);
    setOrbState("error");
    setErrorMessage("Audio could not be loaded.");
  }, []);

  return {
    audioRef,
    audioSrc,
    currentTime,
    duration,
    isPlaying,
    playbackRate: playbackRateState,
    orbState,
    transcript,
    activeTranscriptId,
    canPlay: Boolean(module.audio),
    errorMessage,
    playPause,
    seekTo,
    setPlaybackRate,
    onLoadedMetadata,
    onTimeUpdate,
    onEnded,
    onAudioError
  };
}

function buildPlaybackSegments(
  segments: readonly ModuleAudioSegment[] | undefined,
  fallbackUrl: string | undefined,
  fallbackDurationSec: number | undefined
): PlaybackSegment[] {
  if (segments && segments.length > 0) {
    const result: PlaybackSegment[] = [];
    let cursor = 0;
    for (const segment of segments) {
      if (!segment.url) continue;
      const durationSec = Number.isFinite(segment.durationSec) ? Math.max(0, segment.durationSec) : 0;
      result.push({
        url: segment.url,
        durationSec,
        startOffsetSec: cursor
      });
      cursor += durationSec;
    }
    if (result.length > 0) return result;
  }
  if (fallbackUrl) {
    return [
      {
        url: fallbackUrl,
        durationSec: fallbackDurationSec && Number.isFinite(fallbackDurationSec) ? fallbackDurationSec : 0,
        startOffsetSec: 0
      }
    ];
  }
  return [];
}

function findSegmentForTime(
  segments: readonly PlaybackSegment[],
  timeSec: number
): { index: number; offsetWithinSegment: number } {
  if (segments.length === 0) return { index: 0, offsetWithinSegment: 0 };
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index];
    if (!segment) continue;
    const end = segment.startOffsetSec + segment.durationSec;
    if (timeSec < end || index === segments.length - 1) {
      return {
        index,
        offsetWithinSegment: Math.max(0, timeSec - segment.startOffsetSec)
      };
    }
  }
  return { index: segments.length - 1, offsetWithinSegment: 0 };
}

function buildTranscript(module: JourneyModule, targetDurationSec: number): TranscriptSegment[] {
  const duration = Math.max(1, targetDurationSec || module.audio?.durationSec || 180);
  if (module.audio?.sentenceTimings?.length) {
    const maxEnd = Math.max(...module.audio.sentenceTimings.map((segment) => segment.endSec), module.audio.durationSec, 1);
    const scale = Math.abs(maxEnd - duration) > 0.35 ? duration / maxEnd : 1;
    return module.audio.sentenceTimings.map((segment, index) => ({
      id: `sentence-${index + 1}`,
      text: segment.text,
      startSec: roundTime(segment.startSec * scale),
      endSec: roundTime(Math.min(duration, segment.endSec * scale))
    }));
  }

  const text = readableModuleText(module);
  const sentences = splitSentences(text);
  const weights = sentences.map((sentence) => Math.max(1, sentence.split(/\s+/u).filter(Boolean).length));
  const totalWeight = weights.reduce((total, weight) => total + weight, 0) || 1;
  let cursor = 0;
  return sentences.map((sentence, index) => {
    const startSec = roundTime(cursor);
    const endSec = roundTime(
      index === sentences.length - 1
        ? duration
        : Math.min(duration, cursor + duration * ((weights[index] ?? 1) / totalWeight))
    );
    cursor = endSec;
    return {
      id: `sentence-${index + 1}`,
      text: sentence,
      startSec,
      endSec
    };
  });
}

function roundTime(value: number): number {
  return Math.max(0, Math.round(value * 1000) / 1000);
}

function readableModuleText(module: JourneyModule): string {
  const source = module.ssmlScript
    ?? [module.bridges?.intro, module.bodyNmd, module.bridges?.outro].filter(Boolean).join(" ");
  return decodeEntities(source)
    .replace(/<[^>]+>/gu, " ")
    .replace(/^---[\s\S]*?---/u, " ")
    .replace(/\[[a-z][a-z-]*(?::[^\]]+)?\]/giu, " ")
    .replace(/\{[^}]+\}/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

function splitSentences(text: string): string[] {
  const matches = text.match(/[^.!?]+[.!?]+(?:["')\]]+)?|[^.!?]+$/gu) ?? [];
  return matches.map((sentence) => sentence.trim()).filter(Boolean).slice(0, 80);
}

function decodeEntities(value: string): string {
  return value
    .replace(/&quot;/gu, '"')
    .replace(/&apos;/gu, "'")
    .replace(/&gt;/gu, ">")
    .replace(/&lt;/gu, "<")
    .replace(/&amp;/gu, "&");
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
