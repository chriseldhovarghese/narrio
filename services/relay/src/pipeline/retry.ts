import type { AgentEvent } from "@narrio/shared";
import { retryEvent } from "@narrio/shared";

export interface RetryOptions {
  maxAttempts?: number;
  initialDelayMs?: number;
  maxDelayMs?: number;
  backoffMultiplier?: number;
  jitter?: boolean;
  retryableErrors?: (error: unknown) => boolean;
  onRetry?: (event: AgentEvent) => void;
  agentName?: string;
  signal?: AbortSignal;
}

const DEFAULT_OPTS: Required<Omit<RetryOptions, "retryableErrors" | "onRetry" | "agentName" | "signal">> = {
  maxAttempts: 3,
  initialDelayMs: 500,
  maxDelayMs: 8_000,
  backoffMultiplier: 2,
  jitter: true
};

export class RetryExhaustedError extends Error {
  readonly attempts: number;
  readonly lastError: unknown;
  constructor(attempts: number, lastError: unknown) {
    const message =
      lastError instanceof Error
        ? `Retries exhausted after ${attempts} attempts: ${lastError.message}`
        : `Retries exhausted after ${attempts} attempts`;
    super(message);
    this.name = "RetryExhaustedError";
    this.attempts = attempts;
    this.lastError = lastError;
  }
}

export function isRetryableLlmError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const msg = error.message.toLowerCase();
  // Don't retry on auth / quota / malformed-request — they won't self-heal.
  if (msg.includes("permission denied") || msg.includes("unauthorized")) return false;
  if (msg.includes("invalid argument") || msg.includes("not found")) return false;
  if (msg.includes("quota") || msg.includes("budget")) return false;
  // Retry on transient: timeout, 5xx, rate limit, connection.
  return (
    msg.includes("timeout") ||
    msg.includes("timed out") ||
    msg.includes("5") || // 5xx-ish; combined with conditions above this is safe enough
    msg.includes("rate") ||
    msg.includes("econnreset") ||
    msg.includes("network") ||
    msg.includes("temporar") ||
    msg.includes("empty response")
  );
}

export async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  opts: RetryOptions = {}
): Promise<T> {
  const {
    maxAttempts = DEFAULT_OPTS.maxAttempts,
    initialDelayMs = DEFAULT_OPTS.initialDelayMs,
    maxDelayMs = DEFAULT_OPTS.maxDelayMs,
    backoffMultiplier = DEFAULT_OPTS.backoffMultiplier,
    jitter = DEFAULT_OPTS.jitter,
    retryableErrors = isRetryableLlmError,
    onRetry,
    agentName = "anonymous",
    signal
  } = opts;

  let attempt = 0;
  let lastError: unknown;

  while (attempt < maxAttempts) {
    if (signal?.aborted) {
      throw new Error("retry aborted via signal");
    }
    attempt++;
    try {
      return await fn();
    } catch (caught) {
      lastError = caught;
      const shouldRetry = attempt < maxAttempts && retryableErrors(caught);
      if (!shouldRetry) {
        if (attempt >= maxAttempts) {
          throw new RetryExhaustedError(attempt, caught);
        }
        throw caught;
      }
      const baseDelay = Math.min(
        initialDelayMs * Math.pow(backoffMultiplier, attempt - 1),
        maxDelayMs
      );
      const delay = jitter ? Math.floor(baseDelay * (0.5 + Math.random() * 0.5)) : baseDelay;
      const reason = caught instanceof Error ? caught.message : String(caught);
      if (onRetry) {
        onRetry(retryEvent(agentName, attempt, maxAttempts, delay, reason));
      }
      await sleep(delay, signal);
    }
  }
  throw new RetryExhaustedError(attempt, lastError);
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("aborted"));
      return;
    }
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      cleanup();
      reject(new Error("aborted"));
    };
    const cleanup = () => signal?.removeEventListener("abort", onAbort);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
