import { describe, it, expect } from "vitest";
import { previousMonth, monthStartEnd, monthLabel, pctChange, biggestMoves } from "./cfoMemoLogic";

describe("months", () => {
  it("steps back across a year and finds month ends", () => {
    expect(previousMonth("2027-01")).toBe("2026-12");
    expect(monthStartEnd("2026-02")).toEqual({ start: "2026-02-01", end: "2026-02-28" });
    expect(monthLabel("2026-12")).toBe("December 2026");
  });
});

describe("pctChange", () => {
  it("rounds and handles zero", () => {
    expect(pctChange(100, 118)).toBe(18);
    expect(pctChange(0, 50)).toBeNull();
    expect(pctChange(-100, -50)).toBe(50);
  });
});

describe("biggestMoves", () => {
  it("orders by dollar change", () => {
    const moves = biggestMoves({ fuel: 200, software: 100 }, { fuel: 260, software: 100, marketing: 500 });
    expect(moves.map((m) => m.category)).toEqual(["marketing", "fuel"]);
    expect(moves[1].change).toBe(60);
  });
});
