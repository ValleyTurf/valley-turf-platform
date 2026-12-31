import { describe, expect, it } from "vitest";
import { bookingDateLabel, bookingMessage, daysUntil, planAddedMessage, quoteAcceptedMessage } from "./customerConfirmationsLogic";

const business = { name: "Valley Turf Revival", ownerFirstName: "Ryan" };
const accepted = { name: "Jamie Sample", business, service: "Initial Full Cleaning", price: 325, quoteUrl: "https://x/q/1" };
const plan = { label: "Full cleaning every 3 months", price: 215 };

describe("after accepting", () => {
  it("says what they agreed to", () => {
    expect(quoteAcceptedMessage({ ...accepted, plan: null }).text).toBe(
      "Hi Jamie, thank you for choosing Valley Turf Revival! Here's what you accepted: Initial Full Cleaning, $325. We'll reach out to schedule your visit. Questions? Just reply to this text."
    );
  });
  it("keeps the first visit and the plan price apart", () => {
    const message = quoteAcceptedMessage({ ...accepted, plan });
    expect(message.text).toContain("Initial Full Cleaning, $325. After that: Full cleaning every 3 months, $215 a visit. We'll reach out to schedule your first visit.");
    expect(message.email).toContain("First visit: Initial Full Cleaning, $325\nAfter that: Full cleaning every 3 months, $215 a visit");
  });
  it("covers a plan added later", () => {
    expect(planAddedMessage({ name: null, business, plan }).text).toContain("Hi there, your plan with Valley Turf Revival is added: Full cleaning every 3 months, $215 a visit, starting after your first visit.");
  });
});

describe("booking confirmation", () => {
  it("leaves the time off when none is set", () => {
    expect(bookingDateLabel("2027-01-12T16:00:00Z")).toBe("Tuesday, Jan 12 at 9:00 AM");
    expect(bookingDateLabel("2027-01-12T07:00:00Z")).toBe("Tuesday, Jan 12");
  });
  it("says so when the date moved", () => {
    const base = { name: "Jamie Sample", business, dateLabel: "Tuesday, Jan 12" };
    expect(bookingMessage({ ...base, moved: false }).text).toBe(
      "Hi Jamie, you're booked! Valley Turf Revival will be out to clean your turf on Tuesday, Jan 12. We'll send you a reminder a few days before. Need a different day? Just reply to this text."
    );
    expect(bookingMessage({ ...base, moved: true }).text).toContain("your turf cleaning with Valley Turf Revival has moved to Tuesday, Jan 12.");
  });
  it("counts days", () => {
    expect(daysUntil("2027-01-04", "2026-12-31")).toBe(4);
    expect(daysUntil("2027-01-05", "2026-12-31")).toBe(5);
  });
});
