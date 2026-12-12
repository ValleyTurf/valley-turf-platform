import { describe, it, expect } from "vitest";
import {
  validateHoldDates,
  holdStatus,
  isDateHeld,
  overlapsAny,
  heldShare,
  formatHoldRange,
  addDaysTo,
} from "./vacationHoldLogic";

describe("validateHoldDates", () => {
  it("accepts a normal window and rejects bad ones", () => {
    expect(validateHoldDates("2026-12-20", "2027-01-05", "2026-12-12")).toBeNull();
    expect(validateHoldDates("2027-01-05", "2026-12-20", "2026-12-12")).toBe("The end date is before the start date.");
    expect(validateHoldDates("2026-11-01", "2026-11-10", "2026-12-12")).toBe("That hold is already over.");
    expect(validateHoldDates("", "2026-12-20", "2026-12-12")).toBe("Pick a start and end date.");
    expect(validateHoldDates("2026-12-20", "2027-12-20", "2026-12-12")).not.toBeNull();
  });
});

describe("holdStatus / isDateHeld / overlapsAny", () => {
  const hold = { startDate: "2026-12-20", endDate: "2027-01-05" };
  it("works on inclusive days", () => {
    expect(holdStatus(hold, "2026-12-19")).toBe("upcoming");
    expect(holdStatus(hold, "2026-12-20")).toBe("active");
    expect(holdStatus(hold, "2027-01-05")).toBe("active");
    expect(holdStatus(hold, "2027-01-06")).toBe("ended");
    expect(isDateHeld("2027-01-05", [hold])).toBe(true);
    expect(isDateHeld("2027-01-06", [hold])).toBe(false);
    expect(overlapsAny({ startDate: "2027-01-05", endDate: "2027-01-09" }, [hold])).toBe(true);
    expect(overlapsAny({ startDate: "2027-01-06", endDate: "2027-01-09" }, [hold])).toBe(false);
  });
});

describe("heldShare", () => {
  it("bills the visits left out of the month's normal visits", () => {
    const hold = { startDate: "2027-01-01", endDate: "2027-01-15" };
    expect(heldShare(["2027-01-12", "2027-01-26"], [hold])).toEqual({ normal: 2, kept: 1, share: 0.5 });
    expect(heldShare(["2027-01-20"], [hold]).share).toBe(1);
    expect(heldShare([], [hold]).share).toBe(1);
  });
});

describe("formatHoldRange / addDaysTo", () => {
  it("formats and adds days across years", () => {
    expect(formatHoldRange({ startDate: "2026-12-20", endDate: "2027-01-05" }, "2026-12-12")).toBe(
      "Dec 20 - Jan 5, 2027"
    );
    expect(addDaysTo("2026-12-31", 1)).toBe("2027-01-01");
  });
});
