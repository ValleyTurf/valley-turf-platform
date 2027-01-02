import { describe, expect, it } from "vitest";
import { fromPhoenixInput, holdReason, quickTimes, toPhoenixInput, whenLabel } from "@/lib/sendLaterLogic";

describe("send later", () => {
  // 8 PM on Saturday, January 2 in Phoenix; already the 3rd in UTC.
  const evening = new Date("2027-01-03T03:00:00Z");
  it("offers tomorrow and Monday at 9 in Phoenix", () => {
    expect(quickTimes(evening).map((t) => [t.label, t.at])).toEqual([
      ["Tomorrow", "2027-01-03T16:00:00.000Z"],
      ["Monday", "2027-01-04T16:00:00.000Z"],
    ]);
  });
  it("offers this morning before 9, and Monday only once", () => {
    expect(quickTimes(new Date("2027-01-03T13:00:00Z")).map((t) => t.label)).toEqual(["This morning", "Tomorrow"]);
    expect(quickTimes(new Date("2027-01-04T20:00:00Z")).map((t) => [t.label, t.at.slice(0, 10)])).toEqual([
      ["Tomorrow", "2027-01-05"],
      ["Monday", "2027-01-11"],
    ]);
  });
  it("reads and writes Phoenix time", () => {
    expect(fromPhoenixInput("2027-01-12T09:30")).toBe("2027-01-12T16:30:00.000Z");
    expect(toPhoenixInput("2027-01-12T16:30:00.000Z")).toBe("2027-01-12T09:30");
    expect(fromPhoenixInput("soon")).toBeNull();
    expect(whenLabel("2027-01-03T16:00:00Z", evening)).toBe("tomorrow, 9:00 AM");
    expect(whenLabel("2027-01-12T19:05:00Z", evening)).toBe("Jan 12, 12:05 PM");
  });
  it("holds one they've already answered, or that's hours late", () => {
    const message = { sendAt: "2027-01-03T16:00:00Z", createdAt: "2027-01-03T03:00:00Z", lastHeardAt: null };
    const due = new Date("2027-01-03T16:04:00Z");
    expect(holdReason(message, due)).toBeNull();
    expect(holdReason({ ...message, lastHeardAt: "2027-01-03T02:00:00Z" }, due)).toBeNull();
    expect(holdReason({ ...message, lastHeardAt: "2027-01-03T05:00:00Z" }, due)).toBe("They wrote back first");
    expect(holdReason(message, new Date("2027-01-04T02:00:00Z"))).toBe("It didn't go out on time");
  });
});
