import { describe, it, expect } from "vitest";
import { parseTipCents, tipUrlFor } from "./tipLogic";

describe("parseTipCents", () => {
  it("reads dollar amounts", () => {
    expect(parseTipCents("15")).toEqual({ cents: 1500 });
    expect(parseTipCents("$12.50")).toEqual({ cents: 1250 });
  });
  it("rejects bad, tiny or huge amounts", () => {
    expect("error" in parseTipCents("")).toBe(true);
    expect("error" in parseTipCents("abc")).toBe(true);
    expect("error" in parseTipCents("0.50")).toBe(true);
    expect("error" in parseTipCents("1000")).toBe(true);
    expect("error" in parseTipCents("1.234")).toBe(true);
  });
});

describe("tipUrlFor", () => {
  it("builds the link only with a token", () => {
    expect(tipUrlFor("https://x.com", "abc")).toBe("https://x.com/tip/abc");
    expect(tipUrlFor("https://x.com", null)).toBeNull();
  });
});
