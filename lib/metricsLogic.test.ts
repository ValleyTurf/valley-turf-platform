import { describe, expect, it } from "vitest";
import { deviceFromUserAgent, formatVital, normalizePath, p75, rateVital, referrerHost } from "./metricsLogic";

describe("metricsLogic", () => {
  it("groups id paths", () => {
    expect(normalizePath("/customers/Z2lkOi8vSm9iYmVyL0NsaWVudC8xMDYyOTgzNTY%3D")).toBe("/customers/:id");
    expect(normalizePath("/invoices/123?x=1")).toBe("/invoices/:id");
    expect(normalizePath("/quotes/0f8fad5b-d9cb-469f-a165-70867728950e")).toBe("/quotes/:id");
    expect(normalizePath("/services/turf-cleaning/queen-creek")).toBe("/services/turf-cleaning/queen-creek");
    expect(normalizePath("/")).toBe("/");
    expect(normalizePath("/my-day/")).toBe("/my-day");
  });
  it("rates and formats", () => {
    expect(rateVital("LCP", 2000)).toBe("good");
    expect(rateVital("LCP", 3000)).toBe("needs-improvement");
    expect(rateVital("CLS", 0.4)).toBe("poor");
    expect(formatVital("LCP", 2340)).toBe("2.3s");
    expect(formatVital("INP", 120)).toBe("120ms");
    expect(formatVital("CLS", 0.051)).toBe("0.05");
  });
  it("p75", () => {
    expect(p75([1, 2, 3, 4])).toBe(3);
    expect(p75([])).toBe(null);
    expect(p75([5])).toBe(5);
  });
  it("device and referrer", () => {
    expect(deviceFromUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile")).toBe("mobile");
    expect(deviceFromUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("desktop");
    expect(referrerHost("https://www.google.com/search?q=x", ["valleyturfrevival.com"])).toBe("google.com");
    expect(referrerHost("https://valleyturfrevival.com/about", ["valleyturfrevival.com"])).toBe(null);
  });
});
