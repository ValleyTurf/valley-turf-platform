import { describe, expect, it } from "vitest";
import { nearbyFirst } from "./quoteTrustLogic";

const items = [
  { id: 1, city: "Gilbert" },
  { id: 2, city: "mesa " },
  { id: 3, city: null },
  { id: 4, city: "Mesa" },
];
const ids = (result: { items: { id: number }[] }) => result.items.map((i) => i.id);

describe("nearbyFirst", () => {
  it("uses only their city when there are enough", () => {
    const result = nearbyFirst(items, "Mesa", 2);
    expect(ids(result)).toEqual([2, 4]);
    expect(result.allInCity).toBe(true);
  });
  it("fills in from elsewhere, their city first", () => {
    const result = nearbyFirst(items, "Mesa", 3);
    expect(ids(result)).toEqual([2, 4, 1]);
    expect(result.allInCity).toBe(false);
  });
  it("works with no city, or no photos", () => {
    expect(ids(nearbyFirst(items, null, 2))).toEqual([1, 2]);
    expect(nearbyFirst([], "Mesa", 2)).toEqual({ items: [], allInCity: false });
  });
});
