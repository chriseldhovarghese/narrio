/**
 * Canonical event stream shape emitted by every pipeline agent.
 * Subscribers (orchestrators, UIs, logs) react to these uniformly.
 */

export type AgentEventKind =
  | "progress"
  | "result"
  | "error"
  | "retry"
  | "info";

export interface AgentRetryInfo {
  attempt: number;
  maxAttempts: number;
  delayMs: number;
  reason?: string;
}

export interface AgentErrorInfo {
  message: string;
  recoverable: boolean;
  code?: string;
  cause?: string;
}

export interface AgentProgress {
  current: number;
  total: number;
  label?: string;
}

export interface AgentEvent<TResult = unknown> {
  kind: AgentEventKind;
  agentName: string;
  message?: string;
  progress?: AgentProgress;
  result?: TResult;
  error?: AgentErrorInfo;
  retry?: AgentRetryInfo;
  ts: number;
}

export function progressEvent(
  agentName: string,
  current: number,
  total: number,
  label?: string
): AgentEvent {
  return {
    kind: "progress",
    agentName,
    progress: { current, total, ...(label ? { label } : {}) },
    ts: Date.now()
  };
}

export function resultEvent<T>(agentName: string, result: T): AgentEvent<T> {
  return { kind: "result", agentName, result, ts: Date.now() };
}

export function errorEvent(
  agentName: string,
  message: string,
  recoverable = false,
  code?: string
): AgentEvent {
  return {
    kind: "error",
    agentName,
    error: { message, recoverable, ...(code ? { code } : {}) },
    ts: Date.now()
  };
}

export function retryEvent(
  agentName: string,
  attempt: number,
  maxAttempts: number,
  delayMs: number,
  reason?: string
): AgentEvent {
  return {
    kind: "retry",
    agentName,
    retry: { attempt, maxAttempts, delayMs, ...(reason ? { reason } : {}) },
    ts: Date.now()
  };
}
