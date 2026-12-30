import { describe, expect, it } from "vitest";
import { formatPhone } from "./phoneFormat";
import { phonePatterns } from "./searchUtils";

describe("formatPhone", () => {
  it.each(["4805550123", "480-555-0123", "+14805550123", "1 (480) 555.0123", "(480) 555-0123", "'+14805550123", "\u202a480-555-0123\u202c"])("%s", (raw) => {
    expect(formatPhone(raw)).toBe("(480) 555-0123");
  });

  it.each(["480-555-0123 ext 5", "555-0123", "4805550123 Mike", "480-555-0123 / 602-555-0111", ""])("leaves %s alone", (raw) => {
    expect(formatPhone(raw)).toBe(raw);
  });
});

describe("phonePatterns", () => {
  const finds = (typed: string, saved: string) =>
    phonePatterns(typed).some((p) =>
      new RegExp(`^${p.replace(/%/g, ".*").replace(/_/g, ".")}$`).test(saved)
    );

  it.each(["4805550123", "480-555-0123", "+1 480 555 0123", "480555", "5550123", "555-0123", "0123", "(480) 55", "48055501"])(
    "%s finds the number",
    (typed) => expect(finds(typed, "(480) 555-0123")).toBe(true)
  );

  it("finds a full number saved some other way", () => {
    expect(finds("4805550123", "480-555-0123")).toBe(true);
    expect(finds("(480) 555-0123", "4805550123")).toBe(true);
  });

  it("doesn't find other numbers", () => {
    expect(finds("4805550124", "(480) 555-0123")).toBe(false);
    expect(finds("5550124", "(480) 555-0123")).toBe(false);
  });

  it("is only for numbers", () => {
    expect(phonePatterns("Christine")).toEqual([]);
    expect(phonePatterns("12")).toEqual([]);
    expect(phonePatterns("85142 San Tan")).toEqual([]);
  });
});
