import { describe, it, expect } from "vitest";
import { cleanTag, cleanTags, tagClass, MAX_TAGS } from "./customerTagsLogic";

describe("cleanTag", () => {
  it("trims, collapses spaces and drops empties", () => {
    expect(cleanTag("  Dog   in yard ")).toBe("Dog in yard");
    expect(cleanTag("   ")).toBeNull();
    expect(cleanTag(5)).toBeNull();
  });
});

describe("cleanTags", () => {
  it("drops repeats ignoring case and caps the count", () => {
    expect(cleanTags(["HOA", "hoa", " VIP "])).toEqual(["HOA", "VIP"]);
    expect(cleanTags(Array.from({ length: 20 }, (_, i) => `t${i}`))).toHaveLength(MAX_TAGS);
  });
});

describe("tagClass", () => {
  it("is the same for the same tag in any case", () => {
    expect(tagClass("Snowbird")).toBe(tagClass("snowbird"));
  });
});
