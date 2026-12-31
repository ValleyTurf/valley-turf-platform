import { describe, expect, it } from "vitest";
import { canAsk, matchReviewer, pastedReviews, pickCityReviews, reviewStanding, type ReviewStatus } from "@/lib/reviewAsksLogic";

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

describe("pastedReviews", () => {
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
    expect(pastedReviews(page)).toEqual([
      { reviewer: "Pat Sample", text: "Great service. Brittany was fantastic and brought our old turf back to life!" },
      { reviewer: "Robin T.", text: "Loved it" },
      { reviewer: "Lee Tester", text: "Good" },
    ]);
  });
  it("keeps what Google cut short, and one with no words", () => {
    const page = "Lee 6425.\nLocal Guide · 14 reviews\n\na year ago\nWe had results after the first visit and … More\n\nLike\nJo\n4 reviews\n3 years ago\nWill be using them again More\nReply\nSam Quiet\n3 reviews\na year ago\nResponse from the owner a year ago\nThank you!";
    expect(pastedReviews(page)).toEqual([
      { reviewer: "Lee 6425", text: "We had results after the first visit and..." },
      { reviewer: "Jo", text: "Will be using them again" },
      { reviewer: "Sam Quiet", text: null },
    ]);
  });
  it("takes a plain list too", () => {
    expect(pastedReviews("Pat Sample\n\nRobin Tester\npat sample").map((review) => review.reviewer)).toEqual(["Pat Sample", "Robin Tester"]);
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

describe("pickCityReviews", () => {
  it("puts the fullest first, our old name last, and leaves out a couple of words", () => {
    const long = "x".repeat(80);
    const reviews = [{ text: "Great!" }, { text: `Golden Turf Care ${long}${long}` }, { text: long }, { text: `${long} more` }];
    expect(pickCityReviews(reviews, 3)).toEqual([reviews[3], reviews[2], reviews[1]]);
  });
});
