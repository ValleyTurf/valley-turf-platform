import { describe, expect, it } from "vitest";
import { shortDay } from "./shortDay";

describe("shortDay", () => {
  it("leaves the year off recent days only", () => {
    expect(shortDay("2026-12-26", "2027-01-01")).toBe("Dec 26");
    expect(shortDay("2026-12-26T00:00:00Z", "2027-01-01")).toBe("Dec 26");
    expect(shortDay("2025-12-26", "2027-01-01")).toBe("Dec 26, 2025");
    expect(shortDay(null, "2027-01-01")).toBe("-");
  });
});
