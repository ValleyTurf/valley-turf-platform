import { describe, expect, it } from "vitest";
import { canAsk, matchReviewer, reviewerNames, reviewStanding, type ReviewStatus } from "@/lib/reviewAsksLogic";

const now = new Date("2026-12-31T18:00:00Z");
const status = (changes: Partial<ReviewStatus>): ReviewStatus => ({
  jobber_client_id: "a",
  left_review: false,
  reviewer_name: null,
  never_ask: false,
  skipped_visit_id: null,
  last_asked_at: null,
  ...changes,
});

describe("who can be asked", () => {
  it("asks once, then not for a year", () => {
    expect(reviewStanding(null, now)).toBe("open");
    expect(reviewStanding(status({ last_asked_at: "2026-02-01T00:00:00Z" }), now)).toBe("asked");
    expect(reviewStanding(status({ last_asked_at: "2025-12-01T00:00:00Z" }), now)).toBe("open");
  });
  it("never asks someone who left one, or who we said not to", () => {
    expect(canAsk(status({ left_review: true }), "v1", now)).toBe(false);
    expect(canAsk(status({ never_ask: true }), "v1", now)).toBe(false);
  });
  it("holds a 'not now' until the next visit", () => {
    expect(canAsk(status({ skipped_visit_id: "v1" }), "v1", now)).toBe(false);
    expect(canAsk(status({ skipped_visit_id: "v1" }), "v2", now)).toBe(true);
  });
});

describe("reviewerNames", () => {
  it("picks the people out of a copied reviews page", () => {
    const page = `Reviews
Sort
Newest
Pat Sample
Local Guide · 90 reviews · 203 photos
9 months ago
Great service.  Brittany was fantastic and brought our old turf back to life!
Like
Share
Valley Turf Revival (Owner)
7 months ago
We are so glad you are enjoying your turf again!
Robin T.
4 reviews · 11 photos
a year ago
Loved it
Lee Tester
2 days ago
Good`;
    expect(reviewerNames(page)).toEqual(["Pat Sample", "Robin T.", "Lee Tester"]);
  });
  it("takes a plain list too", () => {
    expect(reviewerNames("Pat Sample\n\nRobin Tester\npat sample")).toEqual(["pat sample", "Robin Tester"]);
  });
});

describe("matchReviewer", () => {
  const customers = [
    { id: "1", name: "Pat Sample", city: "Mesa" },
    { id: "2", name: "Robin Tester", city: null },
    { id: "3", name: "Lee Tester", city: null },
  ];
  it("is sure about the same name", () => {
    expect(matchReviewer("pat sample", customers)).toMatchObject({ exact: true, customers: [{ id: "1" }] });
  });
  it("offers a maybe for an initial or a family name", () => {
    expect(matchReviewer("Robin T.", customers)).toMatchObject({ exact: false, customers: [{ id: "2" }] });
    expect(matchReviewer("Sam Tester", customers).customers.map((c) => c.id)).toEqual(["2", "3"]);
  });
  it("says so when there's nobody", () => {
    expect(matchReviewer("CSH", customers).customers).toEqual([]);
  });
});
