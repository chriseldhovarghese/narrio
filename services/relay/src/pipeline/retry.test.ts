import { describe, expect, it, vi } from "vitest";
import { retryWithBackoff, RetryExhaustedError, isRetryableLlmError } from "./retry.js";

describe("retryWithBackoff", () => {
  it("returns result on first success", async () => {
    const fn = vi.fn(async () => "ok");
    const result = await retryWithBackoff(fn);
    expect(result).toBe("ok");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("retries on transient error and succeeds on attempt 3", async () => {
    let attempts = 0;
    const fn = vi.fn(async () => {
      attempts++;
      if (attempts < 3) throw new Error("Network timeout");
      return "third-time-lucky";
    });

    const onRetry = vi.fn();
    const result = await retryWithBackoff(fn, { initialDelayMs: 1, jitter: false, onRetry });

    expect(result).toBe("third-time-lucky");
    expect(fn).toHaveBeenCalledTimes(3);
    expect(onRetry).toHaveBeenCalledTimes(2);
    expect(onRetry.mock.calls[0]?.[0]?.retry?.attempt).toBe(1);
    expect(onRetry.mock.calls[1]?.[0]?.retry?.attempt).toBe(2);
  });

  it("throws RetryExhaustedError after maxAttempts of failures", async () => {
    const fn = vi.fn(async () => {
      throw new Error("Network timeout");
    });
    await expect(
      retryWithBackoff(fn, { maxAttempts: 3, initialDelayMs: 1, jitter: false })
    ).rejects.toBeInstanceOf(RetryExhaustedError);
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("does NOT retry on non-retryable errors (e.g. permission denied)", async () => {
    const fn = vi.fn(async () => {
      throw new Error("Permission denied: missing aiplatform.user");
    });
    await expect(
      retryWithBackoff(fn, { maxAttempts: 3, initialDelayMs: 1, jitter: false })
    ).rejects.toThrow("Permission denied");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("respects custom retryableErrors predicate", async () => {
    const fn = vi.fn(async () => {
      throw new Error("CustomTransient");
    });
    await expect(
      retryWithBackoff(fn, {
        maxAttempts: 2,
        initialDelayMs: 1,
        jitter: false,
        retryableErrors: (e) => e instanceof Error && e.message === "CustomTransient"
      })
    ).rejects.toBeInstanceOf(RetryExhaustedError);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("aborts when signal triggers", async () => {
    const controller = new AbortController();
    let calls = 0;
    const fn = vi.fn(async () => {
      calls++;
      if (calls === 1) {
        // abort partway through the back-off wait
        setTimeout(() => controller.abort(), 5);
        throw new Error("timeout");
      }
      return "should-never-return";
    });
    await expect(
      retryWithBackoff(fn, {
        maxAttempts: 5,
        initialDelayMs: 50,
        jitter: false,
        signal: controller.signal
      })
    ).rejects.toThrow(/abort/i);
  });
});

describe("isRetryableLlmError", () => {
  it("classifies network/timeout/rate errors as retryable", () => {
    expect(isRetryableLlmError(new Error("Request timeout"))).toBe(true);
    expect(isRetryableLlmError(new Error("Rate limited"))).toBe(true);
    expect(isRetryableLlmError(new Error("ECONNRESET"))).toBe(true);
    expect(isRetryableLlmError(new Error("temporary failure"))).toBe(true);
    expect(isRetryableLlmError(new Error("Vertex returned empty response"))).toBe(true);
  });

  it("classifies auth + quota + malformed-request as NOT retryable", () => {
    expect(isRetryableLlmError(new Error("Permission denied"))).toBe(false);
    expect(isRetryableLlmError(new Error("Unauthorized"))).toBe(false);
    expect(isRetryableLlmError(new Error("Invalid argument: bad json"))).toBe(false);
    expect(isRetryableLlmError(new Error("Model not found"))).toBe(false);
    expect(isRetryableLlmError(new Error("Quota exceeded"))).toBe(false);
  });

  it("returns false for non-Error values", () => {
    expect(isRetryableLlmError("string error")).toBe(false);
    expect(isRetryableLlmError(null)).toBe(false);
    expect(isRetryableLlmError(undefined)).toBe(false);
  });
});
