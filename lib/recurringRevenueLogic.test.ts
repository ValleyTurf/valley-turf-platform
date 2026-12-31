import { describe, expect, it } from "vitest";
import { movesByMonth, realStart, type RecurringJob } from "@/lib/recurringRevenueLogic";

const job = (changes: Partial<RecurringJob>): RecurringJob => ({
  jobId: "j1", clientId: "a", name: "Pat Sample", title: null, value: 100, startedOn: null, canceledOn: null, active: true, cancelReason: null, ...changes,
});

describe("realStart", () => {
  it("doesn't call someone new because their schedule was changed", () => {
    expect(realStart("2026-12-05", "2026-03-02")).toBe("2026-03-02");
    expect(realStart("2026-12-05", "2026-12-05")).toBe("2026-12-05");
    expect(realStart("2026-12-05", null)).toBe("2026-12-05");
    expect(realStart(null, "2026-03-02")).toBeNull();
  });
});

describe("movesByMonth", () => {
  it("names who joined and who left, biggest first", () => {
    const months = movesByMonth([
      job({ jobId: "1", clientId: "a", name: "Small", value: 50, startedOn: "2026-12-03" }),
      job({ jobId: "2", clientId: "b", name: "Big", value: 150, startedOn: "2026-12-20" }),
      job({ jobId: "3", clientId: "c", name: "Gone", canceledOn: "2026-12-09", active: false, cancelReason: "Moved" }),
    ]);
    expect(months.get("2026-12")!.joined.map((m) => m.name)).toEqual(["Big", "Small"]);
    expect(months.get("2026-12")!.left).toMatchObject([{ name: "Gone", note: "Moved" }]);
  });
  it("spots a change of plan on both sides", () => {
    const months = movesByMonth([
      job({ jobId: "1", canceledOn: "2026-11-28", active: false }),
      job({ jobId: "2", startedOn: "2026-12-02" }),
    ]);
    expect(months.get("2026-11")!.left[0].note).toBe("Changed plan");
    expect(months.get("2026-12")!.joined[0].note).toBe("Changed plan");
  });
  it("says when they still have another plan", () => {
    const months = movesByMonth([job({ jobId: "1", canceledOn: "2026-12-01", active: false }), job({ jobId: "2", startedOn: "2025-01-01" })]);
    expect(months.get("2026-12")!.left[0].note).toBe("Still on another plan");
  });
});
