import { describe, expect, it } from "vitest";
import { channelFromAttribution, parseAttribution } from "./leadAttributionLogic";
import { CAPTION_COUNT, POST_PLACES, postCaption, postLink, postTagline } from "./postCaption";

describe("postCaption", () => {
  it("puts a link where links work, and points to the bio where they don't", () => {
    const facebook = postCaption({ place: "facebook", city: "Phoenix", isPair: true, variant: 0 });
    expect(facebook).toContain("Before and after in Phoenix.");
    expect(facebook).toContain("utm_source=facebook");
    const instagram = postCaption({ place: "instagram", city: "Queen Creek", isPair: false, variant: 0 });
    expect(instagram).toContain("link in bio");
    expect(instagram).toContain("#queencreekaz");
    expect(instagram.includes("http")).toBe(false);
    expect(postCaption({ place: "google", city: null, isPair: true, variant: 1 }).includes("331-4596")).toBe(false);
  });

  it("reads well without a city", () => {
    for (let variant = 0; variant < CAPTION_COUNT; variant++) {
      for (const isPair of [true, false]) {
        const text = postCaption({ place: "nextdoor", city: null, isPair, variant });
        expect(/ in \.| in ,|null|undefined|  /.test(text)).toBe(false);
      }
    }
  });

  it("uses links the CRM recognizes as that channel", () => {
    for (const place of POST_PLACES) {
      const seen = parseAttribution(postLink(place.value), "", ["valleyturfrevival.com"], new Date("2026-12-24"));
      expect(channelFromAttribution(seen)).toBe(place.value);
    }
  });
});

describe("postTagline", () => {
  it("leaves the phone number and website off for Google only", () => {
    expect(postTagline("google")).not.toMatch(/\d|\.com/);
    expect(postTagline("facebook")).toContain("(480) 331-4596");
  });
});
