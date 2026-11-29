import { describe, expect, it } from "vitest";
import {
  collapseRepeatStops,
  mileageCsv,
  orderByCompletion,
  phoenixDayBounds,
  roundMiles,
  routeDescription,
} from "./mileageLogic";

describe("phoenixDayBounds", () => {
  it("runs 07:00 UTC to 07:00 UTC", () => {
    expect(phoenixDayBounds("2026-11-28")).toEqual({
      startIso: "2026-11-28T07:00:00.000Z",
      endIso: "2026-11-29T07:00:00.000Z",
    });
  });
});

describe("stops", () => {
  const visits = [
    { clientId: "b", completedAt: "2026-11-28T20:00:00Z" },
    { clientId: "a", completedAt: "2026-11-28T17:00:00Z" },
    { clientId: "a", completedAt: "2026-11-28T18:00:00Z" },
    { clientId: null, completedAt: "2026-11-28T19:00:00Z" },
    { clientId: null, completedAt: "2026-11-28T19:30:00Z" },
  ];

  it("orders by finish time", () => {
    expect(orderByCompletion(visits).map((v) => v.clientId)).toEqual(["a", "a", null, null, "b"]);
  });

  it("merges repeat visits at one customer but keeps unknown customers", () => {
    const collapsed = collapseRepeatStops(orderByCompletion(visits));
    expect(collapsed.map((v) => v.clientId)).toEqual(["a", null, null, "b"]);
  });
});

describe("formatting", () => {
  it("rounds to a tenth of a mile", () => {
    expect(roundMiles(12.34)).toBe(12.3);
    expect(roundMiles(12.36)).toBe(12.4);
  });

  it("describes the route from home and back", () => {
    expect(routeDescription(["Smith", null])).toBe("Home > Smith > Customer > Home");
  });

  it("writes a CSV with quoting", () => {
    const csv = mileageCsv([
      { tripDate: "2026-11-28", kind: "route", miles: 41.25, purpose: "Customer service visits", description: "Home > Smith, Jr > Home", incomplete: false },
      { tripDate: "2026-11-29", kind: "extra", miles: 8, purpose: "Supply run", description: null, incomplete: true },
    ]);
    const lines = csv.trim().split("\n");
    expect(lines[0]).toBe("Date,Type,Miles,Business purpose,Route / details,Note");
    expect(lines[1]).toBe('2026-11-28,Daily route,41.3,Customer service visits,"Home > Smith, Jr > Home",');
    expect(lines[2].startsWith("2026-11-29,Added trip,8.0,Supply run,,")).toBe(true);
  });
});
