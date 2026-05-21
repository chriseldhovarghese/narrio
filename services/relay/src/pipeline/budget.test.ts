import { describe, expect, it } from "vitest";
import { BudgetGuard, BudgetExceededError } from "./budget.js";

describe("BudgetGuard", () => {
  it("starts with full remaining budget", () => {
    const g = new BudgetGuard({ limitUsd: 1.0 });
    expect(g.totalSpentUsd).toBe(0);
    expect(g.remainingUsd).toBeCloseTo(1.0, 6);
  });

  it("charges and tracks remaining", () => {
    const g = new BudgetGuard({ limitUsd: 1.0 });
    const charge = g.charge({
      modelName: "gemini-3.1-pro-preview",
      inputTokens: 1000,
      outputTokens: 1000,
      agentName: "structurer"
    });
    // 1000/1000 * 0.00125 + 1000/1000 * 0.005 = 0.00625
    expect(charge.costUsd).toBeCloseTo(0.00625, 6);
    expect(g.totalSpentUsd).toBeCloseTo(0.00625, 6);
    expect(g.remainingUsd).toBeCloseTo(0.99375, 6);
  });

  it("throws BudgetExceededError when a charge would exceed limit", () => {
    const g = new BudgetGuard({ limitUsd: 0.01 });
    expect(() =>
      g.charge({
        modelName: "gemini-3.1-pro-preview",
        inputTokens: 5000,
        outputTokens: 5000,
        agentName: "structurer"
      })
    ).toThrow(BudgetExceededError);
    // not recorded on rejection
    expect(g.totalSpentUsd).toBe(0);
  });

  it("BudgetExceededError carries useful metadata", () => {
    const g = new BudgetGuard({ limitUsd: 0.001, agentName: "validator" });
    try {
      g.charge({
        modelName: "gemini-3.1-pro-preview",
        inputTokens: 1000,
        outputTokens: 1000
      });
      throw new Error("expected throw");
    } catch (caught) {
      expect(caught).toBeInstanceOf(BudgetExceededError);
      const err = caught as BudgetExceededError;
      expect(err.limitUsd).toBe(0.001);
      expect(err.chargeUsd).toBeGreaterThan(0);
      expect(err.agentName).toBe("validator");
    }
  });

  it("aggregates spend across multiple charges from different agents", () => {
    const g = new BudgetGuard({ limitUsd: 5.0 });
    g.charge({
      modelName: "gemini-3.1-flash-lite-preview",
      inputTokens: 10_000,
      outputTokens: 1_000,
      agentName: "validator"
    });
    g.charge({
      modelName: "gemini-3.1-pro-preview",
      inputTokens: 5_000,
      outputTokens: 5_000,
      agentName: "structurer"
    });
    const snap = g.snapshot();
    expect(snap.charges.length).toBe(2);
    expect(snap.charges[0]?.agentName).toBe("validator");
    expect(snap.charges[1]?.agentName).toBe("structurer");
    expect(snap.spentUsd).toBeCloseTo(snap.charges[0]!.costUsd + snap.charges[1]!.costUsd, 6);
  });

  it("assertCanCharge throws without recording when over-budget", () => {
    const g = new BudgetGuard({ limitUsd: 0.001 });
    expect(() =>
      g.assertCanCharge("gemini-3.1-pro-preview", 100_000, 100_000)
    ).toThrow(BudgetExceededError);
    expect(g.totalSpentUsd).toBe(0);
  });

  it("treats unknown model as zero cost (until pricing updated)", () => {
    const g = new BudgetGuard({ limitUsd: 0.001 });
    const charge = g.charge({
      modelName: "gemini-7.0-future" as never,
      inputTokens: 100_000,
      outputTokens: 100_000
    });
    expect(charge.costUsd).toBe(0);
  });

  it("constructor rejects non-positive limit", () => {
    expect(() => new BudgetGuard({ limitUsd: 0 })).toThrow();
    expect(() => new BudgetGuard({ limitUsd: -1 })).toThrow();
  });
});
