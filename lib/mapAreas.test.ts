import { describe, expect, it } from "vitest";
import { buildAreaRows, countKinds, customerTotal, NO_AREA, placeOfClosest, type AreaDot } from "./mapAreas";

const dot = (kind: AreaDot["kind"], zip: string | null, city: string | null): AreaDot => ({ kind, zip, city });
const dots = [
  dot("current", "85142", "Queen Creek"),
  dot("current", "85142", "Queen Creek"),
  dot("no_service", "85142", "San Tan Valley"),
  dot("door_hanger", "85142", "Queen Creek"),
  dot("current", "85295", "Gilbert"),
  dot("past", "85298", "Gilbert"),
  dot("recent", "85298", "Gilbert"),
  dot("past", null, null),
];

describe("buildAreaRows", () => {
  it("sorts by the chosen kind and names each zip's main city", () => {
    const rows = buildAreaRows(dots, "zip", "current");
    expect(rows.map((row) => row.key)).toEqual(["85142", "85295", "85298", NO_AREA]);
    expect(rows[0]).toMatchObject({ note: "Queen Creek", customers: 3 });
    expect(rows[0].counts.door_hanger).toBe(1);
  });

  it("groups by city, and sorts by name or by customers", () => {
    expect(buildAreaRows(dots, "city", "area").map((row) => row.label)).toEqual(["Gilbert", "Queen Creek", "San Tan Valley", "No City"]);
    expect(buildAreaRows(dots, "city", "customers")[0]).toMatchObject({ label: "Gilbert", customers: 3, note: null });
  });

  it("adds up to the counts at the top, with nobody left out", () => {
    const totals = countKinds(dots);
    for (const mode of ["zip", "city"] as const) {
      const rows = buildAreaRows(dots, mode, "current");
      expect(rows.reduce((sum, row) => sum + row.counts.past, 0)).toBe(totals.past);
      expect(rows.reduce((sum, row) => sum + row.customers, 0)).toBe(customerTotal(totals));
    }
  });
});

describe("placeOfClosest", () => {
  const near = { latitude: 33.25, longitude: -111.64, zip: "85142", city: "Queen Creek" };
  const far = { latitude: 33.45, longitude: -112.07, zip: "85004", city: "Phoenix" };
  const noZip = { latitude: 33.2501, longitude: -111.6401, zip: null, city: "Queen Creek" };

  it("uses the closest customer that has an address", () => {
    expect(placeOfClosest({ latitude: 33.2501, longitude: -111.6401 }, [far, noZip, near])).toEqual({ zip: "85142", city: "Queen Creek" });
  });

  it("is blank when there are no customers", () => {
    expect(placeOfClosest(near, [])).toEqual({ zip: null, city: null });
  });
});
