import { describe, expect, it } from "vitest";
import { buildNeeds, type NeedsInput } from "./needsYouLogic";

const nothing: NeedsInput = {
  today: "2027-01-02",
  now: new Date("2027-01-02T20:00:00Z"),
  disputes: [],
  replies: [],
  onHold: [],
  leads: [],
  unpaid: [],
  toSend: [],
  toInvoice: [],
  noCosts: [],
  notDone: [],
  tasks: [],
};
const visit = (name: string, day: string) => ({ name, service: "Monthly Maintenance", day });

describe("buildNeeds", () => {
  it("is empty when nothing is waiting", () => {
    expect(buildNeeds(nothing)).toEqual([]);
    // Unpaid but not due yet isn't something to do.
    expect(buildNeeds({ ...nothing, unpaid: [{ name: "Lehi Cove", clientId: null, amount: 500, due: "2027-01-02" }] })).toEqual([]);
    expect(buildNeeds({ ...nothing, tasks: [{ text: "Call", due: "2027-02-01" }] })).toEqual([]);
  });

  it("puts a dispute first and adds up what's overdue", () => {
    const needs = buildNeeds({
      ...nothing,
      disputes: [{ name: "Pat", amount: 225, reason: "Says it wasn't them", answerBy: "2027-01-12", url: "https://x" }],
      replies: [{ clientId: "c1", name: "Lee", since: "2027-01-02T16:00:00Z" }],
      unpaid: [
        { name: "Katie Ray", clientId: "c2", amount: 200, due: "2026-12-26" },
        { name: "Patrick Durkin", clientId: "c3", amount: 150, due: "2026-12-18" },
      ],
      tasks: [
        { text: "Call the HOA", due: "2027-01-02" },
        { text: "Look at turf", due: null },
      ],
    });
    expect(needs.map((need) => [need.key, need.count, need.title, need.sub])).toEqual([
      ["dispute-0", 1, "Pat disputed $225", "Answer by Jan 12 or they win"],
      ["replies", 1, "Person waiting on a reply", "Lee"],
      ["overdue", 2, "Overdue invoices, $350", "Katie Ray, Patrick Durkin"],
      ["tasks-due", 1, "Task due", "Call the HOA"],
      ["tasks", 1, "Task with no date", "Look at turf"],
    ]);
    expect(needs[1].lines[0].value).toBe("4h");
  });

  it("lists monthly invoices waiting to go out", () => {
    const toSend = [
      { clientId: "a/b=", name: "Lehi Cove", amount: 500 },
      { clientId: "c", name: "Hampton Villas", amount: 200 },
    ];
    const [need] = buildNeeds({ ...nothing, toSend });
    expect([need.title, need.sub, need.href]).toEqual(["Monthly invoices ready to send, $700", "Lehi Cove, Hampton Villas", "/invoices?show=draft"]);
    expect(buildNeeds({ ...nothing, toSend: toSend.slice(0, 1) })[0].href).toBe("/customers/a%2Fb%3D?tab=billing");
  });

  it("names each person once and says when", () => {
    const [need] = buildNeeds({ ...nothing, notDone: [visit("Brooke", "2026-12-07"), visit("Brooke", "2026-09-07")] });
    expect([need.title, need.sub, need.href]).toEqual([
      "Past visits never marked done",
      "Brooke, Sep 7 to Dec 7",
      "/schedule?view=day&date=2026-12-07",
    ]);
  });

  it("keeps a long list short", () => {
    const [need] = buildNeeds({ ...nothing, toInvoice: Array.from({ length: 12 }, (_, i) => visit(`Customer ${i}`, "2026-12-20")) });
    expect(need.count).toBe(12);
    expect(need.sub).toBe("Customer 0, Customer 1, Customer 2 and 9 more");
    expect(need.lines).toHaveLength(9);
    expect(need.lines[8].text).toBe("and 4 more");
  });
});
