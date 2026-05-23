import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { RealtimeOrbState } from "@narrio/shared";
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

export function useModulePlayback(input: UseModulePlaybackInput): UseModulePlaybackResult {
  const { story, module } = input;
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const progressEventKey = useRef<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(module.audio?.durationSec ?? 0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRateState, setPlaybackRateState] = useState(module.voiceParams?.paceMultiplier ?? 1);
  const [orbState, setOrbState] = useState<RealtimeOrbState>(module.audio ? "idle" : "error");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const audioSrc = module.audio?.url ?? "";

  useEffect(() => {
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
    const totalDuration = duration || module.audio?.durationSec || 0;
    const next = clamp(timeSec, 0, totalDuration);
    const element = audioRef.current;
    if (element) element.currentTime = next;
    setCurrentTime(next);
    setOrbState(isPlaying ? "narrating" : "idle");
  }, [duration, isPlaying, module.audio?.durationSec]);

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
    setCurrentTime(audioRef.current?.currentTime ?? 0);
  }, []);

  const onEnded = useCallback(() => {
    setIsPlaying(false);
    setOrbState("listening");
  }, []);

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
