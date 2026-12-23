import { describe, expect, it } from "vitest";
import { cityInSearch, currentPage, findOpportunities, isUsefulSearch, searchGroupKey } from "./searchOpportunitiesLogic";

const q = (key: string, impressions: number, position: number, clicks = 0) => ({ key, impressions, position, clicks });

describe("searchOpportunitiesLogic", () => {
  it("groups searches that mean the same thing", () => {
    const key = searchGroupKey("artificial turf cleaning peoria");
    expect(searchGroupKey("turf cleaners peoria az")).toBe(key);
    expect(searchGroupKey("artificial grass cleaning peoria arizona")).toBe(key);
    expect(searchGroupKey("turf cleaning mesa") === key).toBe(false);
  });

  it("skips other states, the business name and unrelated searches", () => {
    expect(isUsefulSearch("artificial turf cleaning san jose")).toBe(false);
    expect(isUsefulSearch("valley turf revival")).toBe(false);
    expect(isUsefulSearch("sewage cleanup san tan valley")).toBe(false);
    expect(isUsefulSearch("turf cleaning company")).toBe(true);
  });

  it("reads the longest city name and follows retired pages", () => {
    expect(cityInSearch("turf cleaning sun city west")?.slug).toBe("sun-city-west");
    expect(cityInSearch("turf cleaning company")).toBe(null);
    expect(currentPage("/services/turf-cleaning/cave-creek")).toBe("/services/turf-cleaning");
    expect(currentPage("/service-areas/peoria")).toBe("/service-areas");
    expect(currentPage("/service-areas/phoenix")).toBe("/service-areas/phoenix");
    expect(currentPage("/service-areas/mesa")).toBe("/service-areas/mesa");
    expect(currentPage("/")).toBe("/");
  });

  it("ranks close, often-shown searches first and says what to do", () => {
    const found = findOpportunities(
      [
        q("turf cleaning company", 97, 10.6),
        q("artificial turf cleaning companies", 60, 11.3),
        q("artificial turf cleaning chandler", 147, 53.8),
        q("turf cleaning mesa", 26, 25.8),
        q("turf cleaning glendale az", 20, 9.8),
        q("turf cleaning laveen", 2, 17),
        q("pet safe turf cleaning", 30, 2),
      ],
      [
        { query: "turf cleaning company", page: "/", impressions: 97, position: 10.6 },
        { query: "turf cleaning mesa", page: "/services/turf-cleaning/mesa", impressions: 26, position: 25.8 },
        { query: "artificial turf cleaning chandler", page: "/service-areas/chandler", impressions: 147, position: 53.8 },
      ],
      [q("turf cleaning company", 50, 15), q("turf cleaning mesa", 1, 40)]
    );
    expect(found[0].search).toBe("turf cleaning company");
    expect(found[0].variants).toBe(1);
    expect(found[0].shown).toBe(157);
    expect(found[0].previousPosition).toBe(15);
    expect(found[0].kind).toBe("page-two");
    const by = Object.fromEntries(found.map((o) => [o.search, o]));
    expect(by["turf cleaning mesa"].kind).toBe("wrong-page");
    expect(by["turf cleaning mesa"].page).toBe("/service-areas/mesa");
    expect(by["turf cleaning mesa"].previousPosition).toBe(null);
    expect(by["turf cleaning glendale az"].kind).toBe("no-city-page");
    expect(by["artificial turf cleaning chandler"].kind).toBe("far-back");
    expect(found.length).toBe(4);
  });
});
