import { describe, expect, it } from "vitest";
import { ago, countBy, dueForCheckIn, fillName, leaveOut, type GroupPerson } from "@/lib/groupTextLogic";

const today = "2027-01-02";
const person = (x: Partial<GroupPerson> = {}): GroupPerson => ({
  id: "a",
  name: "Cathy Sample",
  city: "Mesa",
  tags: [],
  plan: null,
  lastVisit: "2026-07-03",
  nextVisit: null,
  lastTexted: null,
  waiting: false,
  canceled: false,
  no: null,
  askAgain: null,
  ...x,
});

describe("text a group", () => {
  it("finds who is due for a check-in", () => {
    expect(dueForCheckIn(person(), today)).toBe(true);
    expect(dueForCheckIn(person({ askAgain: "2026-12-30" }), today)).toBe(true);
    for (const not of [
      { plan: "Monthly" },
      { nextVisit: "2027-01-09" },
      { canceled: true },
      { lastVisit: null },
      { lastVisit: "2026-11-01" },
      { lastVisit: "2025-01-01" },
      { no: "moved" },
      { askAgain: "2027-02-01" },
    ])
      expect(dueForCheckIn(person(not), today)).toBe(false);
  });
  it("leaves out anyone texted lately or waiting on us", () => {
    expect(leaveOut(person(), today)).toBeNull();
    expect(leaveOut(person({ lastTexted: "2026-12-28" }), today)).toBe("texted lately");
    expect(leaveOut(person({ lastTexted: "2026-12-01" }), today)).toBeNull();
    expect(leaveOut(person({ no: "not interested" }), today)).toBe("not interested");
    expect(leaveOut(person({ waiting: true }), today)).toBe("waiting on a reply");
  });
  it("writes each name in", () => {
    expect(fillName("Hi {first_name}, ready?", "cathy Sample")).toBe("Hi Cathy, ready?");
    expect(fillName("Hi {first_name}, ready?", "Hampton Villas")).toBe("Hi there, ready?");
  });
  it("says how long ago, and counts cities", () => {
    expect([ago("2026-07-03", today), ago("2027-01-01", today), ago("2024-06-01", today)]).toEqual(["6 months ago", "1 day ago", "3 years ago"]);
    expect(countBy([person(), person(), person({ city: "Gilbert" }), person({ city: "" })], (p) => [p.city])).toEqual([
      { value: "Mesa", count: 2 },
      { value: "Gilbert", count: 1 },
    ]);
  });
});
