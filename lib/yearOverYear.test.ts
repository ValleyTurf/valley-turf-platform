import { describe, expect, it } from "vitest";
import { yearOverYear, yearOverYearRange } from "@/lib/yearOverYear";

describe("yearOverYear", () => {
  it("covers the 12 finished months, oldest first", () => {
    const months = yearOverYear([{ date: "2025-01-15", total: 10 }], "2027-01-01");
    expect(months).toHaveLength(12);
    expect([months[0].month, months[11].month]).toEqual(["2026-01", "2026-12"]);
    expect(yearOverYearRange("2027-01-01")).toEqual({ start: "2025-01-01", end: "2026-12-31" });
    expect(yearOverYearRange("2026-03-15")).toEqual({ start: "2024-03-01", end: "2026-02-28" });
  });
  it("puts each month next to the same one a year earlier, starting where our records do", () => {
    const months = yearOverYear(
      [
        { date: "2026-02-03", total: 100 },
        { date: "2026-02-20", total: 50 },
        { date: "2025-02-11", total: 80 },
        { date: "2026-03-02", total: 999 },
        { date: null, total: 5 },
      ],
      "2026-03-15"
    );
    expect(months).toHaveLength(1);
    expect(months[0]).toEqual({ month: "2026-02", thisYear: 150, lastYear: 80 });
    expect(months.some((month) => month.thisYear === 999)).toBe(false);
  });
});
