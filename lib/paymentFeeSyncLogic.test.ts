import { describe, expect, it } from "vitest";
import { detectOrder, isUnchanged, planSync } from "./paymentFeeSyncLogic";

const NOW = new Date("2026-11-28T14:00:00Z");

describe("detectOrder", () => {
  it("reads direction from first and last entry dates", () => {
    expect(detectOrder("2026-11-20T00:00:00Z", "2026-07-01T00:00:00Z")).toBe("newest_first");
    expect(detectOrder("2026-07-01T00:00:00Z", "2026-11-20T00:00:00Z")).toBe("oldest_first");
  });
  it("is unknown without usable dates", () => {
    expect(detectOrder(null, "2026-11-20T00:00:00Z")).toBe("unknown");
    expect(detectOrder("2026-11-20T00:00:00Z", "2026-11-20T00:00:00Z")).toBe("unknown");
  });
});

describe("planSync", () => {
  it("does a full scan with no history", () => {
    expect(planSync(null, NOW).mode).toBe("full");
    expect(planSync({}, NOW).mode).toBe("full");
  });
  it("does a full scan when the order was unknown", () => {
    expect(
      planSync({ order: "unknown", fullScanAt: "2026-11-27T00:00:00Z" }, NOW).mode
    ).toBe("full");
  });
  it("repeats the full scan weekly", () => {
    expect(
      planSync({ order: "newest_first", fullScanAt: "2026-11-10T00:00:00Z" }, NOW).mode
    ).toBe("full");
  });
  it("newest-first reads from the top, incrementally", () => {
    const plan = planSync({ order: "newest_first", fullScanAt: "2026-11-27T00:00:00Z" }, NOW);
    expect(plan.mode).toBe("incremental");
    expect(plan.startCursor).toBeNull();
  });
  it("oldest-first resumes from the saved cursor, or does a full scan without one", () => {
    const base = { order: "oldest_first" as const, fullScanAt: "2026-11-27T00:00:00Z" };
    const plan = planSync({ ...base, endCursor: "abc" }, NOW);
    expect(plan.mode).toBe("incremental");
    expect(plan.startCursor).toBe("abc");
    expect(planSync(base, NOW).mode).toBe("full");
  });
});

describe("isUnchanged", () => {
  const stored = { amount: 125, fee_amount: 3.93, surcharge_amount: 0 };
  it("matches identical amounts and ignores float noise", () => {
    expect(isUnchanged(stored, { ...stored, fee_amount: 3.9300001 })).toBe(true);
  });
  it("flags new and changed records", () => {
    expect(isUnchanged(undefined, stored)).toBe(false);
    expect(isUnchanged(stored, { ...stored, fee_amount: 4.1 })).toBe(false);
  });
});
