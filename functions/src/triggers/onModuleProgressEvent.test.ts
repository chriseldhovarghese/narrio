import { describe, expect, it } from "vitest";
import { extractCurrentModuleOrder } from "./onModuleProgressEvent.js";

describe("extractCurrentModuleOrder", () => {
  it("accepts supported module order fields", () => {
    expect(extractCurrentModuleOrder({ currentModuleOrder: 3 })).toBe(3);
    expect(extractCurrentModuleOrder({ moduleOrder: 4 })).toBe(4);
    expect(extractCurrentModuleOrder({ order: 5 })).toBe(5);
  });

  it("rejects missing or invalid progress events", () => {
    expect(extractCurrentModuleOrder(undefined)).toBeNull();
    expect(extractCurrentModuleOrder({ currentModuleOrder: 0 })).toBeNull();
    expect(extractCurrentModuleOrder({ currentModuleOrder: 1.5 })).toBeNull();
    expect(extractCurrentModuleOrder({ currentModuleOrder: "2" })).toBeNull();
  });
});
