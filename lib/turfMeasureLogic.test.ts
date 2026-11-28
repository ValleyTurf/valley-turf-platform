import { describe, expect, it } from "vitest";
import { polygonAreaSqFt, rangeForSqFt, totalSqFt, type LatLng } from "./turfMeasureLogic";

// A rectangle about 40 ft (east-west) by 25 ft (north-south) near Queen Creek.
const LAT = 33.25;
const FT_PER_DEG_LAT = 110_574 * 3.28084;
const FT_PER_DEG_LNG = 111_320 * Math.cos((LAT * Math.PI) / 180) * 3.28084;

function rect(widthFt: number, heightFt: number, lat = LAT, lng = -111.63): LatLng[] {
  const dLng = widthFt / FT_PER_DEG_LNG;
  const dLat = heightFt / FT_PER_DEG_LAT;
  return [
    { lat, lng },
    { lat, lng: lng + dLng },
    { lat: lat + dLat, lng: lng + dLng },
    { lat: lat + dLat, lng },
  ];
}

function near(actual: number, expected: number, tolerance: number): boolean {
  return Math.abs(actual - expected) <= tolerance;
}

describe("polygonAreaSqFt", () => {
  it("measures a rectangle", () => {
    expect(near(polygonAreaSqFt(rect(40, 25)), 1000, 10)).toBe(true);
  });
  it("does not care which way the corners go", () => {
    expect(near(polygonAreaSqFt([...rect(40, 25)].reverse()), 1000, 10)).toBe(true);
  });
  it("needs at least three points", () => {
    expect(polygonAreaSqFt(rect(40, 25).slice(0, 2))).toBe(0);
  });
});

describe("totalSqFt", () => {
  it("adds areas and subtracts cut-outs", () => {
    const total = totalSqFt([
      { points: rect(40, 25) },
      { points: rect(20, 20, LAT + 0.001) },
      { points: rect(10, 10, LAT + 0.002), cutOut: true },
    ]);
    expect(near(total, 1300, 20)).toBe(true);
  });
  it("never goes below zero", () => {
    expect(totalSqFt([{ points: rect(10, 10), cutOut: true }])).toBe(0);
  });
});

describe("rangeForSqFt", () => {
  it("maps square feet to the pricing range", () => {
    expect(rangeForSqFt(120)).toBe("<300");
    expect(rangeForSqFt(300)).toBe("300-500");
    expect(rangeForSqFt(500)).toBe("300-500");
    expect(rangeForSqFt(501)).toBe("500-750");
    expect(rangeForSqFt(842)).toBe("750-1000");
    expect(rangeForSqFt(3000)).toBe("2750-3000");
    expect(rangeForSqFt(3001)).toBe(">3000");
  });
});
