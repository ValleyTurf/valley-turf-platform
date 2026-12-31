import { describe, expect, it } from "vitest";
import { addressPattern } from "@/lib/searchUtils";

const finds = (search: string, address: string) => {
  const pattern = addressPattern(search);
  if (!pattern) return false;
  return new RegExp(`^${pattern.replace(/%/g, ".*")}$`, "i").test(address);
};

describe("addressPattern", () => {
  it("finds a street however it was saved", () => {
    for (const search of ["1234 e main st", "1234 main", "1234 East Main Street, Mesa", "main street"]) {
      expect(finds(search, "1234 East Main Street")).toBe(true);
      expect(finds(search, "1234 E. Main St")).toBe(true);
    }
  });
  it("starts at the house number", () => {
    expect(finds("234 main", "1234 E Main St")).toBe(false);
  });
  it("works on a number alone, and skips anything too short", () => {
    expect(finds("1234", "1234 E Main St")).toBe(true);
    expect(addressPattern("12")).toBeNull();
    expect(addressPattern("e")).toBeNull();
  });
});
