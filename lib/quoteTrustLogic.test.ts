import { describe, expect, it } from "vitest";
import { pickPhotos, shortReview, withoutQuoteMarks } from "./quoteTrustLogic";

const at = (id: number, city: string | null) => ({ id, city });
const ids = (rows: { id: number }[]) => rows.map((r) => r.id);

describe("pickPhotos", () => {
  const pairs = [at(1, "Scottsdale"), at(2, "gilbert "), at(3, "Tempe")];
  const photos = [at(4, "Phoenix"), at(5, "Gilbert"), at(6, "Mesa"), at(7, "Mesa"), at(8, "Mesa"), at(9, "Peoria")];

  it("sticks to their city even when that's just one before and after", () => {
    const picked = pickPhotos(pairs, photos, "Gilbert");
    expect(ids(picked.pairs)).toEqual([2]);
    expect(ids(picked.photos)).toEqual([5]);
    expect(picked.city).toBe("Gilbert");
  });
  it("three photos are enough without a before and after", () => {
    const picked = pickPhotos(pairs, photos, "Mesa");
    expect(picked.pairs).toEqual([]);
    expect(ids(picked.photos)).toEqual([6, 7, 8]);
    expect(picked.city).toBe("Mesa");
  });
  it("shows anywhere, and names no city, when theirs has too few", () => {
    for (const city of ["Peoria", null]) {
      const picked = pickPhotos(pairs, photos, city);
      expect(ids(picked.pairs)).toEqual([1, 2]);
      expect(ids(picked.photos)).toEqual([4, 5, 6]);
      expect(picked.city).toBeNull();
    }
  });
});

describe("shortReview", () => {
  it("leaves a short one alone", () => {
    expect(shortReview("Great  service.")).toBe("Great service.");
  });
  it("cuts a long one after a whole sentence and says so", () => {
    const text = `They did an amazing job on our turf. ${"It smells so fresh now! ".repeat(12)}`;
    const short = shortReview(text, 100);
    expect(short).toBe("They did an amazing job on our turf. It smells so fresh now! It smells so fresh now! ...");
  });
  it("cuts at a word when there's no sentence to stop at", () => {
    expect(shortReview("word ".repeat(40), 22)).toBe("word word word word...");
  });
});

it("drops quote marks around a review, not inside it", () => {
  expect(withoutQuoteMarks("\u201cGreat service.\u201d")).toBe("Great service.");
  expect(withoutQuoteMarks('He said "wow" twice')).toBe('He said "wow" twice');
});
