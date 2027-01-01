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

  it("finds the city, state and zip on a comma-less line", () => {
    expect(parseOneLineAddress("19147 E Via Del Verde Queen Creek AZ 85142")).toEqual({
      street: "19147 E Via Del Verde",
      city: "Queen Creek",
      state: "AZ",
      zip: "85142",
    });
  });

  it("finds a city with no comma before it", () => {
    expect(parseOneLineAddress("12 E Sample Ln San Tan Valley, AZ 85140")).toEqual({
      street: "12 E Sample Ln",
      city: "San Tan Valley",
      state: "AZ",
      zip: "85140",
    });
    expect(parseOneLineAddress("20 W Sample St Buckeye, AZ")).toMatchObject({ street: "20 W Sample St", city: "Buckeye" });
    expect(parseOneLineAddress("20 S Sample Mesa, AZ 85208")).toMatchObject({ street: "20 S Sample", city: "Mesa" });
  });

  it("doesn't take a street name for a city", () => {
    expect(parseOneLineAddress("20 Mesa, AZ 85208")).toMatchObject({ street: "20 Mesa", city: null });
    expect(parseOneLineAddress("20 N Phoenix Rd, AZ")).toMatchObject({ street: "20 N Phoenix Rd", city: null });
  });

  it("handles a comma between the state and zip", () => {
    expect(parseOneLineAddress("23 S Sample St, Queen Creek, AZ, 85142")).toEqual({
      street: "23 S Sample St",
      city: "Queen Creek",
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
