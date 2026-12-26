import { describe, expect, it } from "vitest";
import { cleanTapDetail, countableReadings, deviceFromUserAgent, formatVital, normalizePath, p75, rateVital, referrerHost } from "./metricsLogic";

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

describe("tap readings", () => {
  const tap = (over: object) => ({ metric: "INP", metric_id: "a", detail: null, value: 1, ...over });

  it("counts a page visit once, using its latest report", () => {
    const rows = [tap({ value: 900 }), tap({ value: 300 }), tap({ metric_id: "b", value: 40 })];
    expect(countableReadings(rows).map((r) => r.value)).toEqual([900, 40]);
  });

  it("keeps the same visit's other measurements", () => {
    expect(countableReadings([tap({}), tap({ metric: "CLS" })])).toHaveLength(2);
  });

  it("skips tap readings from before each one had an id, not other old readings", () => {
    const rows = [tap({ metric_id: null }), tap({ metric: "LCP", metric_id: null }), tap({ metric: "LCP", metric_id: null })];
    expect(countableReadings(rows).map((r) => r.metric)).toEqual(["LCP", "LCP"]);
  });

  it("leaves out taps that took the person out of the app", () => {
    const left = { what: "a: Call", wait: 0, work: 1, paint: 7000, left: true };
    expect(countableReadings([tap({ detail: left })])).toEqual([]);
  });

  it("cleans what the browser sends", () => {
    expect(cleanTapDetail({ what: " button: Save ", wait: -5, work: "12.4", paint: "x", left: "yes" })).toEqual({
      what: "button: Save",
      wait: 0,
      work: 12,
      paint: 0,
      left: false,
    });
    expect(cleanTapDetail("nope")).toBeNull();
  });
});
