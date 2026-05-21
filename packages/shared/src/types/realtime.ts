/**
 * Realtime playback layer — the runtime conversational agent's tool surface.
 * See Phase 5 of ROADMAP for full design (the "two-agent illusion" pattern).
 */

export type PlaybackToolName =
  | "pause_narration"
  | "resume_narration"
  | "seek_to"
  | "next_module"
  | "previous_module"
  | "inject_aside"
  | "rewrite_module_body"
  | "regenerate_tts"
  | "regenerate_paragraph"
  | "answer_inline";

export interface RealtimeToolDef {
  name: PlaybackToolName;
  description: string;
  /** JSON-schema-shaped argument descriptor for function-calling. */
  parametersSchema: Record<string, unknown>;
}

// ─── Tool argument shapes ────────────────────────────────────────────────

export interface PauseNarrationArgs {
  /** Optional reason for telemetry. */
  reason?: string;
}

export interface ResumeNarrationArgs {
  /** Resume from a specific timestamp; defaults to last pause point. */
  fromTimestampSec?: number;
}

export interface SeekToArgs {
  timestampSec: number;
}

export interface NextModuleArgs {
  /** If true, requests the orchestrator to ensure module N+1 is pre-rendered. */
  ensureReady?: boolean;
}

export type PreviousModuleArgs = NextModuleArgs;

export interface InjectAsideArgs {
  text: string;
  voiceId?: string;
}

export interface RewriteModuleBodyArgs {
  moduleId: string;
  /** Natural-language instruction for the modularizer to apply. */
  instruction: string;
  scope?: "module" | "story";
}

export interface RegenerateTtsArgs {
  moduleId: string;
  voiceId?: string;
  paceMultiplier?: number;
  style?: string;
}

export interface RegenerateParagraphArgs {
  moduleId: string;
  paragraphIndex: number;
  instruction: string;
}

export interface AnswerInlineArgs {
  question: string;
  answer: string;
}

export type PlaybackToolArgs =
  | { name: "pause_narration"; args: PauseNarrationArgs }
  | { name: "resume_narration"; args: ResumeNarrationArgs }
  | { name: "seek_to"; args: SeekToArgs }
  | { name: "next_module"; args: NextModuleArgs }
  | { name: "previous_module"; args: PreviousModuleArgs }
  | { name: "inject_aside"; args: InjectAsideArgs }
  | { name: "rewrite_module_body"; args: RewriteModuleBodyArgs }
  | { name: "regenerate_tts"; args: RegenerateTtsArgs }
  | { name: "regenerate_paragraph"; args: RegenerateParagraphArgs }
  | { name: "answer_inline"; args: AnswerInlineArgs };

// ─── Realtime event stream ───────────────────────────────────────────────

export type RealtimeEventKind =
  | "session.opened"
  | "session.closed"
  | "audio.started"
  | "audio.paused"
  | "audio.resumed"
  | "audio.completed"
  | "narration.transcript"
  | "user.transcript"
  | "tool.called"
  | "tool.result"
  | "tool.error"
  | "module.updated"
  | "error";

export interface RealtimeEvent {
  kind: RealtimeEventKind;
  moduleId?: string;
  data?: Record<string, unknown>;
  ts: number;
}

export type RealtimeOrbState =
  | "idle"
  | "listening"
  | "thinking"
  | "speaking"
  | "narrating"
  | "error";
