import { describe, expect, it } from "vitest";
import { frequencyFromTitle, howOftenPaid, monthlyValue, movesByMonth, type Plan } from "@/lib/recurringRevenueLogic";

const plan = (changes: Partial<Plan>): Plan => ({
  clientId: "a",
  name: "Pat Sample",
  price: 100,
  frequency: "monthly",
  startedOn: "2026-06-01",
  endedOn: null,
  ...changes,
});
const names = (movers: { name: string }[] | undefined) => (movers ?? []).map((mover) => mover.name);

describe("monthlyValue", () => {
  it("counts weekly and every-2-weeks plans at their flat monthly price", () => {
    expect(monthlyValue(500, "weekly")).toBe(500);
    expect(monthlyValue(75, "biweekly")).toBe(75);
  });
  it("spreads the rest over the year", () => {
    expect(monthlyValue(562.5, "semiannual")).toBe(93.75);
    expect(monthlyValue(300, "quarterly")).toBe(100);
    expect(howOftenPaid("semiannual")).toBe("every 6 months");
  });
});

describe("frequencyFromTitle", () => {
  it("reads the old system's names", () => {
    expect(frequencyFromTitle("Jones - Quarterly Turf Cleaning")).toBe("quarterly");
    expect(frequencyFromTitle("Carll - Bimonthly Turf Cleaning")).toBe("bimonthly");
    expect(frequencyFromTitle("Griffin - Semi-Annual Turf Cleaning")).toBe("semiannual");
    expect(frequencyFromTitle("Winch - Full - Monthly")).toBe("monthly");
    expect(frequencyFromTitle("Bi-Weekly Maintenance")).toBe("biweekly");
    expect(frequencyFromTitle("Initial Full Cleaning")).toBeNull();
  });
});

describe("movesByMonth", () => {
  it("doesn't call a change of plan somebody new", () => {
    const months = movesByMonth(
      [plan({ startedOn: "2025-06-05", endedOn: "2026-05-14" }), plan({ startedOn: "2026-06-20" })],
      new Map([["a", ["2025-06-05", "2026-05-14", "2026-06-20"]]]),
    );
    expect([...months.keys()]).toEqual(["2025-06"]);
    expect(months.get("2025-06")!.left).toEqual([]);
  });
  it("joins on the cleaning that led to the plan, and says if they go back further", () => {
    const months = movesByMonth(
      [plan({ price: 562.5, frequency: "semiannual", startedOn: "2026-12-21" })],
      new Map([["a", ["2025-02-10", "2025-08-27", "2026-07-17", "2026-12-21"]]]),
    );
    expect(months.has("2026-12")).toBe(false);
    expect(months.get("2026-07")!.joined[0]).toMatchObject({ on: "2026-07-17", customerSince: "2025-02-10", value: 93.75 });
  });
  it("counts somebody whose first plan visit is still ahead", () => {
    const months = movesByMonth([plan({ startedOn: "2027-01-23" })], new Map([["a", ["2026-10-23"]]]));
    expect(months.get("2026-10")!.joined[0].customerSince).toBeNull();
  });
  it("never joins before the first cleaning, whatever the plan's start date says", () => {
    const months = movesByMonth([plan({ startedOn: "2025-10-01" })], new Map([["a", ["2026-07-20"]]]));
    expect([...months.keys()]).toEqual(["2026-07"]);
  });
  it("leaves once, when the last plan closes", () => {
    const months = movesByMonth(
      [
        plan({ price: 45, startedOn: "2025-07-22", endedOn: "2026-06-19" }),
        plan({ price: 109, startedOn: "2025-04-09", endedOn: "2026-06-02" }),
        plan({ clientId: "b", name: "Still Here", startedOn: "2025-04-09", endedOn: "2026-06-02" }),
        plan({ clientId: "b", name: "Still Here", startedOn: "2025-09-09" }),
      ],
      new Map(),
    );
    expect(months.get("2026-06")!.left).toMatchObject([{ name: "Pat Sample", value: 154 }]);
  });
  it("counts somebody who left and came back much later", () => {
    const months = movesByMonth(
      [plan({ startedOn: "2025-01-10", endedOn: "2025-06-10" }), plan({ startedOn: "2026-03-10" })],
      new Map([["a", ["2025-01-10", "2026-03-10"]]]),
    );
    expect(names(months.get("2025-06")?.left)).toEqual(["Pat Sample"]);
    expect(names(months.get("2026-03")?.joined)).toEqual(["Pat Sample"]);
  });
});
