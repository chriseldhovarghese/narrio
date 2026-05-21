import type { GeminiModel } from "./llm/vertex.js";

export class BudgetExceededError extends Error {
  readonly limitUsd: number;
  readonly spentUsd: number;
  readonly chargeUsd: number;
  readonly agentName?: string | undefined;
  constructor(args: {
    limitUsd: number;
    spentUsd: number;
    chargeUsd: number;
    agentName?: string;
  }) {
    const { limitUsd, spentUsd, chargeUsd, agentName } = args;
    super(
      `Budget exceeded${agentName ? ` in ${agentName}` : ""}: spent $${spentUsd.toFixed(4)} + charge $${chargeUsd.toFixed(4)} > limit $${limitUsd.toFixed(4)}`
    );
    this.name = "BudgetExceededError";
    this.limitUsd = limitUsd;
    this.spentUsd = spentUsd;
    this.chargeUsd = chargeUsd;
    this.agentName = agentName;
  }
}

/**
 * Per-1k-token USD prices for Gemini models (rough, May 2026 list pricing).
 * Update when official rates change — caller can override per-instance.
 */
export const DEFAULT_GEMINI_PRICING: Record<string, { inputPer1k: number; outputPer1k: number }> = {
  "gemini-3.1-pro-preview": { inputPer1k: 0.00125, outputPer1k: 0.005 },
  "gemini-3.1-flash-lite-preview": { inputPer1k: 0.00010, outputPer1k: 0.00040 },
  "gemini-2.5-pro": { inputPer1k: 0.00125, outputPer1k: 0.005 },
  "gemini-2.5-flash": { inputPer1k: 0.000075, outputPer1k: 0.00030 },
  "gemini-flash": { inputPer1k: 0.00010, outputPer1k: 0.00040 },
  "gemini-pro": { inputPer1k: 0.00125, outputPer1k: 0.005 }
};

export interface BudgetGuardOptions {
  limitUsd: number;
  pricing?: Record<string, { inputPer1k: number; outputPer1k: number }>;
  jobId?: string;
  agentName?: string;
}

export interface BudgetUsageSnapshot {
  spentUsd: number;
  limitUsd: number;
  remainingUsd: number;
  charges: BudgetCharge[];
}

export interface BudgetCharge {
  agentName: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  at: number;
}

export class BudgetGuard {
  private spentUsd = 0;
  private readonly charges: BudgetCharge[] = [];

  constructor(private readonly opts: BudgetGuardOptions) {
    if (opts.limitUsd <= 0) {
      throw new Error("BudgetGuard requires limitUsd > 0");
    }
  }

  get limitUsd(): number {
    return this.opts.limitUsd;
  }

  get remainingUsd(): number {
    return Math.max(0, this.opts.limitUsd - this.spentUsd);
  }

  get totalSpentUsd(): number {
    return this.spentUsd;
  }

  /**
   * Compute cost for a model usage (does not record).
   */
  costOf(modelName: string, inputTokens: number, outputTokens: number): number {
    const pricing = (this.opts.pricing ?? DEFAULT_GEMINI_PRICING)[modelName];
    if (!pricing) return 0; // unknown model — treat as free, but caller should know
    return (inputTokens / 1000) * pricing.inputPer1k + (outputTokens / 1000) * pricing.outputPer1k;
  }

  /**
   * Charge usage and assert we're still within the budget. Throws BudgetExceededError if not.
   */
  charge(args: {
    modelName: GeminiModel | string;
    inputTokens: number;
    outputTokens: number;
    agentName?: string;
  }): BudgetCharge {
    const costUsd = this.costOf(args.modelName, args.inputTokens, args.outputTokens);
    const projected = this.spentUsd + costUsd;
    if (projected > this.opts.limitUsd) {
      throw new BudgetExceededError({
        limitUsd: this.opts.limitUsd,
        spentUsd: this.spentUsd,
        chargeUsd: costUsd,
        agentName: args.agentName ?? this.opts.agentName ?? "anonymous"
      });
    }
    this.spentUsd = projected;
    const entry: BudgetCharge = {
      agentName: args.agentName ?? this.opts.agentName ?? "anonymous",
      model: args.modelName,
      inputTokens: args.inputTokens,
      outputTokens: args.outputTokens,
      costUsd,
      at: Date.now()
    };
    this.charges.push(entry);
    return entry;
  }

  /**
   * Throw if a hypothetical charge would exceed the limit (no recording).
   */
  assertCanCharge(modelName: string, inputTokens: number, outputTokens: number): void {
    const costUsd = this.costOf(modelName, inputTokens, outputTokens);
    if (this.spentUsd + costUsd > this.opts.limitUsd) {
      throw new BudgetExceededError({
        limitUsd: this.opts.limitUsd,
        spentUsd: this.spentUsd,
        chargeUsd: costUsd,
        agentName: this.opts.agentName ?? "anonymous"
      });
    }
  }

  snapshot(): BudgetUsageSnapshot {
    return {
      spentUsd: this.spentUsd,
      limitUsd: this.opts.limitUsd,
      remainingUsd: this.remainingUsd,
      charges: [...this.charges]
    };
  }
}
