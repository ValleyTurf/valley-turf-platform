import { describe, expect, it } from "vitest";
import { monthShares, scaleLines } from "@/lib/visitOverhead";

describe("scaleLines", () => {
  it("keeps the proportions and adds up to the share", () => {
    const lines = scaleLines(
      [
        { label: "N2", amount: 8 },
        { label: "Jobber", amount: 4 },
      ],
      9,
    );
    expect(lines.map((line) => line.amount)).toEqual([6, 3]);
    expect(scaleLines([], 9)).toEqual([]);
  });
});

describe("monthShares", () => {
  it("uses what the customer's own invoices were given, and counts their visits", () => {
    const shares = monthShares(
      [
        { issueDate: "2026-12-01", overhead: 40 },
        { issueDate: "2026-12-20", overhead: 10 },
        { issueDate: "2026-11-01", overhead: 7 },
      ],
      ["2026-12-02", "2026-12-09", "2026-12-16", "2026-11-04"],
      ["2026-12", "2026-11", "2027-01"],
    );
    expect(shares.get("2026-12")).toEqual({ overhead: 50, visits: 3 });
    expect(shares.get("2026-11")).toEqual({ overhead: 7, visits: 1 });
    expect(shares.get("2027-01")).toEqual({ overhead: null, visits: 1 });
  });
});
