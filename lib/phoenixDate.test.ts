import { describe, expect, it } from "vitest";
import { phoenixDayOf, phoenixToday, toDateOnly, toPhoenixDateString } from "./phoenixDate";

describe("phoenixToday", () => {
  it("is still today after 5pm in Phoenix, when UTC has moved on", () => {
    // 5:52pm Phoenix on Dec 14 (an invoice sent then was saved as Dec 15).
    expect(phoenixToday(new Date("2026-12-15T00:52:00Z"))).toBe("2026-12-14");
  });

  it("keeps New Year's Eve evening in the old year", () => {
    expect(phoenixToday(new Date("2027-01-01T03:00:00Z"))).toBe("2026-12-31");
  });

  it("matches UTC earlier in the day", () => {
    expect(phoenixToday(new Date("2026-12-14T16:00:00Z"))).toBe("2026-12-14");
  });
});

describe("phoenixDayOf", () => {
  it("saves an evening payment on the day it was paid", () => {
    expect(phoenixDayOf("2026-12-24T01:30:00.000Z")).toBe("2026-12-23");
  });

  it("leaves a plain date alone", () => {
    expect(phoenixDayOf("2026-12-24")).toBe("2026-12-24");
    expect(toDateOnly("2026-12-24")).toBe("2026-12-24");
  });
});

describe("toPhoenixDateString", () => {
  it("agrees with the time zone database, every seven hours for three years", () => {
    const real = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Phoenix" });
    for (let at = Date.parse("2025-01-01T00:00:00Z"); at < Date.parse("2028-01-01T00:00:00Z"); at += 7 * 3_600_000 - 1000)
      expect(toPhoenixDateString(new Date(at).toISOString())).toBe(real.format(at));
  });
});
