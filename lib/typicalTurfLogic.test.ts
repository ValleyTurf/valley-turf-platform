import { describe, expect, it } from "vitest";
import { CITY_CONTENT } from "@/app/site/cityContent";
import { PAGE_AREAS } from "@/app/site/serviceAreas";
import { typicalTurf } from "./typicalTurfLogic";

const range = (r: string) => ({ turf_size_sqft: null, turf_size_range: r });

describe("typicalTurf", () => {
  it("uses the middle half and ignores outliers", () => {
    const rows = ["300-500", "500-750", "500-750", "750-1000", "750-1000", "750-1000", "1000-1250", "2750-3000"].map(range);
    expect(typicalTurf(rows)).toEqual({ low: 500, high: 1250 });
  });

  it("says nothing without enough known sizes", () => {
    expect(typicalTurf([range("300-500"), range("<300"), { turf_size_sqft: null, turf_size_range: null }])).toBe(null);
  });
});

describe("city page copy", () => {
  const entries = Object.entries(CITY_CONTENT);

  it("only covers cities that have a page", () => {
    expect(entries.filter(([slug]) => !PAGE_AREAS.some((a) => a.slug === slug)).map(([slug]) => slug)).toEqual([]);
  });

  it("never repeats a title, description or paragraph between cities", () => {
    const text = entries.flatMap(([, c]) => [
      c.title,
      c.description,
      ...c.sections.flatMap((s) => s.paragraphs),
      ...c.faqs.map((f) => f.question),
      ...c.faqs.map((f) => f.answer),
    ]);
    expect(text.filter((t, i) => text.indexOf(t) !== i)).toEqual([]);
  });

  it("fits Google's snippet and avoids distance talk", () => {
    expect(entries.filter(([, c]) => c.description.length > 165).map(([slug, c]) => `${slug} ${c.description.length}`)).toEqual([]);
    expect(entries.filter(([, c]) => /\b(minutes away|miles|drive)\b/i.test(JSON.stringify(c))).map(([slug]) => slug)).toEqual([]);
  });
});
