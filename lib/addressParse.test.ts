import { describe, it, expect } from "vitest";
import { parseOneLineAddress } from "./addressParse";

describe("parseOneLineAddress", () => {
  it("splits a normal comma address", () => {
    expect(parseOneLineAddress("123 Main St, Queen Creek, AZ 85142")).toEqual({
      street: "123 Main St",
      city: "Queen Creek",
      state: "AZ",
      zip: "85142",
    });
  });

  it("handles a unit, a country and no zip", () => {
    expect(parseOneLineAddress("45 E Elm Ave, Apt 3, Gilbert, AZ, USA")).toEqual({
      street: "45 E Elm Ave, Apt 3",
      city: "Gilbert",
      state: "AZ",
      zip: null,
    });
  });

  it("pulls state and zip off a comma-less line", () => {
    expect(parseOneLineAddress("19147 E Via Del Verde Queen Creek AZ 85142")).toEqual({
      street: "19147 E Via Del Verde Queen Creek",
      city: null,
      state: "AZ",
      zip: "85142",
    });
  });

  it("keeps anything else as the street", () => {
    expect(parseOneLineAddress("Lot 12 by the clubhouse")).toEqual({
      street: "Lot 12 by the clubhouse",
      city: null,
      state: null,
      zip: null,
    });
    expect(parseOneLineAddress("  ")).toEqual({ street: null, city: null, state: null, zip: null });
  });
});
