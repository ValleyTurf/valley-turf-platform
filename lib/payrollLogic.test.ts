import { describe, expect, it } from "vitest";
import { payrollCsv, payrollPerson, splitOvertime, weekStart } from "./payrollLogic";

const period = { startDate: "2026-12-20", endDate: "2027-01-02" };
const hours = (day: string, count: number) => ({ day, minutes: count * 60 });
const person = { id: "a", name: "Casey Sample", owner: false, rate: 16 };

describe("splitOvertime", () => {
  it("counts each Sunday-to-Saturday week on its own", () => {
    expect(weekStart("2026-12-26")).toBe("2026-12-20");
    expect(weekStart("2026-12-27")).toBe("2026-12-27");
    // 44 hours, then 36: 4 hours of overtime, not zero.
    const shifts = [hours("2026-12-21", 30), hours("2026-12-26", 14), hours("2026-12-28", 36)];
    expect(splitOvertime(shifts, period)).toEqual({ regular: 76 * 60, overtime: 4 * 60 });
  });

  it("counts hours already paid earlier in the same week", () => {
    const short = { startDate: "2026-12-16", endDate: "2026-12-19" };
    const shifts = [hours("2026-12-14", 20), hours("2026-12-15", 10), hours("2026-12-17", 14)];
    expect(splitOvertime(shifts, short)).toEqual({ regular: 10 * 60, overtime: 4 * 60 });
  });

  it("is all overtime once the week is past 40", () => {
    expect(splitOvertime([hours("2026-12-21", 41), hours("2026-12-22", 5)], period)).toEqual({ regular: 40 * 60, overtime: 6 * 60 });
  });
});

describe("payrollPerson", () => {
  it("adds up pay and tips before taxes", () => {
    const line = payrollPerson(person, [hours("2026-12-21", 42)], 25.5, period);
    expect(line).toMatchObject({ regular: 40, overtime: 2, tips: 25.5, total: 40 * 16 + 2 * 24 + 25.5, include: true });
  });

  it("pays each shift at the rate that day", () => {
    const line = payrollPerson({ ...person, rate: 17.5 }, [{ ...hours("2026-12-21", 10), rate: 15.5 }, hours("2026-12-28", 10)], 0, period);
    expect(line).toMatchObject({ regular: 20, rates: [15.5, 17.5], total: 330 });
  });

  it("leaves owners and people with nothing unchecked", () => {
    expect(payrollPerson({ ...person, owner: true }, [hours("2026-12-21", 5)], 10, period).include).toBe(false);
    expect(payrollPerson(person, [], 0, period).include).toBe(false);
    expect(payrollPerson(person, [], 10, period).include).toBe(true);
  });
});

describe("payrollCsv", () => {
  it("is one line per person", () => {
    const line = payrollPerson({ ...person, name: "Casey Ann Sample" }, [hours("2026-12-21", 7.5)], 12, period);
    expect(payrollCsv([line])).toBe("last_name,first_name,regular_hours,overtime_hours,paycheck_tips\r\nAnn Sample,Casey,7.50,0.00,12.00");
  });
});
