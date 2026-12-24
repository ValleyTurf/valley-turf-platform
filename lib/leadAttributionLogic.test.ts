import { describe, it, expect } from "vitest";
import {
  channelFromAttribution,
  describeAttribution,
  hasSignal,
  parseAttribution,
  sanitizeAttribution,
} from "./leadAttributionLogic";

const own = ["valleyturfrevival.com"];
const now = new Date("2026-12-07T18:00:00Z");

describe("parseAttribution", () => {
  it("reads a Google Ads click", () => {
    const a = parseAttribution("https://valleyturfrevival.com/services/x?gclid=abc&utm_campaign=spring", "", own, now);
    expect(a.gclid).toBe("abc");
    expect(a.utmCampaign).toBe("spring");
    expect(a.landingPath).toBe("/services/x");
    expect(hasSignal(a)).toBe(true);
    expect(channelFromAttribution(a)).toBe("google");
    expect(describeAttribution(a)).toBe("Google Ads, campaign spring (landed on /services/x)");
  });
  it("ignores our own site as a referrer", () => {
    const a = parseAttribution("https://valleyturfrevival.com/", "https://www.valleyturfrevival.com/about", own, now);
    expect(a.referrerHost).toBeNull();
    expect(hasSignal(a)).toBe(false);
  });
  it("recognizes social and search referrers", () => {
    expect(channelFromAttribution(parseAttribution("https://valleyturfrevival.com/", "https://l.facebook.com/", own, now))).toBe("facebook");
    expect(channelFromAttribution(parseAttribution("https://valleyturfrevival.com/", "https://www.google.com/", own, now))).toBe("google");
    expect(channelFromAttribution(parseAttribution("https://valleyturfrevival.com/", "https://nextdoor.com/p/1", own, now))).toBe("nextdoor");
    expect(channelFromAttribution(parseAttribution("https://valleyturfrevival.com/", "https://www.tiktok.com/", own, now))).toBe("tiktok");
    expect(channelFromAttribution(parseAttribution("https://valleyturfrevival.com/", "https://www.yelp.com/", own, now))).toBeNull();
  });
});

describe("sanitizeAttribution", () => {
  it("drops junk and keeps known fields", () => {
    expect(sanitizeAttribution("nope")).toBeNull();
    expect(sanitizeAttribution({ gclid: "x", evil: "y" })?.gclid).toBe("x");
    expect(sanitizeAttribution({})).toBeNull();
  });
});
