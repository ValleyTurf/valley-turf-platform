import { customerServiceName } from "@/lib/serviceNames";
import { describe, it, expect } from "vitest";
import {
  describeVisit,
  escapeLikePattern,
  invoiceBalanceLabel,
  isCustomerVisibleInvoiceStatus,
  loginLinkRateLimited,
  phoenixDaysUntil,
  portalPlans,
} from "./portalLogic";

// Phoenix is UTC-7: 9:00am Phoenix = 16:00 UTC.
const NOW = new Date("2026-11-23T20:00:00Z"); // Mon Nov 23, 1pm Phoenix

describe("describeVisit", () => {
  it("shows only the month when the visit is more than 4 days out", () => {
    const v = describeVisit("2026-12-03T16:00:00Z", NOW);
    expect(v?.lockedIn).toBe(false);
    expect(v?.label).toBe("December 2026");
  });
  it("shows the day and time once within 4 days, in Phoenix time", () => {
    const v = describeVisit("2026-11-27T16:00:00Z", NOW); // Fri Nov 27 9:00am Phoenix
    expect(v?.lockedIn).toBe(true);
    expect(v?.label.includes("Friday")).toBe(true);
    expect(v?.label.includes("9:00")).toBe(true);
    expect(v?.label.includes("AM")).toBe(true);
  });
  it("treats exactly 4 days out as locked in and 5 days as not", () => {
    expect(describeVisit("2026-11-27T16:00:00Z", NOW)?.lockedIn).toBe(true);
    expect(describeVisit("2026-11-28T16:00:00Z", NOW)?.lockedIn).toBe(false);
  });
  it("uses the Phoenix calendar day for late-evening UTC times", () => {
    // 11pm Phoenix Nov 22 = 06:00 UTC Nov 23: still "today" minus one day
    expect(phoenixDaysUntil(new Date("2026-11-23T06:00:00Z"), NOW)).toBe(-1);
  });
  it("handles missing or bad dates", () => {
    expect(describeVisit(null, NOW) === null).toBe(true);
    expect(describeVisit("nonsense", NOW) === null).toBe(true);
  });
});

describe("invoices", () => {
  it("hides drafts and voids only", () => {
    expect(isCustomerVisibleInvoiceStatus("draft")).toBe(false);
    expect(isCustomerVisibleInvoiceStatus("DRAFT")).toBe(false);
    expect(isCustomerVisibleInvoiceStatus("void")).toBe(false);
    expect(isCustomerVisibleInvoiceStatus("sent")).toBe(true);
    expect(isCustomerVisibleInvoiceStatus("paid")).toBe(true);
    expect(isCustomerVisibleInvoiceStatus("AWAITING_PAYMENT")).toBe(true);
  });
  it("labels balances", () => {
    expect(invoiceBalanceLabel("sent", 50)).toBe("due");
    expect(invoiceBalanceLabel("PAID", 0)).toBe("paid");
    expect(invoiceBalanceLabel("sent", 0)).toBe("none");
  });
});

describe("sign-in protections", () => {
  it("escapes ILIKE wildcards", () => {
    expect(escapeLikePattern("%")).toBe("\\%");
    expect(escapeLikePattern("a_b@x.com")).toBe("a\\_b@x.com");
  });
  it("limits links per window", () => {
    expect(loginLinkRateLimited(2)).toBe(false);
    expect(loginLinkRateLimited(3)).toBe(true);
  });
});

import { formatPastVisitDate, isCompletedVisit } from "./portalLogic";

describe("past visits", () => {
  it("treats completed_at or COMPLETED status as completed", () => {
    expect(isCompletedVisit(null, "2026-11-12T20:00:00Z")).toBe(true);
    expect(isCompletedVisit("completed", null)).toBe(true);
    expect(isCompletedVisit("UPCOMING", null)).toBe(false);
    expect(isCompletedVisit(null, null)).toBe(false);
  });
  it("formats the date in Phoenix time", () => {
    // 11pm Phoenix Nov 12 = 06:00 UTC Nov 13: still Nov 12 for the customer
    expect(formatPastVisitDate("2026-11-13T06:00:00Z").includes("Nov 12")).toBe(true);
    expect(formatPastVisitDate(null)).toBe("Date unknown");
  });
});

describe("what customers see on the portal", () => {
  it("shows the date once a confirmation was sent", () => {
    const now = new Date("2026-12-31T18:00:00Z");
    expect(describeVisit("2027-01-20T16:00:00Z", now)?.label).toBe("January 2027");
    expect(describeVisit("2027-01-20T16:00:00Z", now, true)?.label).toBe("Wednesday, Jan 20 at 9:00 AM");
  });

  it("uses plain service names", () => {
    expect(customerServiceName("Jamie Sample - Maintenance - Monthly")).toBe("Monthly Maintenance");
    expect(customerServiceName("Jamie Sample - Full - Monthly")).toBe("Full Cleaning");
    expect(customerServiceName("Lehi Cove - Weekly Turf Maintenance - Dog Park")).toBe("Weekly Turf Maintenance - Dog Park");
    expect(customerServiceName(null)).toBe("Turf cleaning");
  });

  it("describes their plan", () => {
    const monthly = { title: "S - Maintenance - Monthly", total: "135.00", recurrence_frequency: "monthly" };
    expect(portalPlans([monthly, { ...monthly, title: "S - Full - Monthly" }])).toEqual([
      { name: "Monthly Maintenance", howOften: "every month", price: 135, includedFrom: "Monthly Maintenance" },
    ]);
    expect(portalPlans([{ title: "S - Quarterly Turf Cleaning", total: 225, recurrence_frequency: "quarterly" }])).toEqual([
      { name: "Quarterly Turf Cleaning", howOften: "every 3 months", price: 225, includedFrom: "Full Cleaning" },
    ]);
    expect(portalPlans([{ title: "S - Bi-Weekly Maintenance", total: 140, recurrence_frequency: "biweekly" }])[0].price).toBeNull();
    expect(portalPlans([{ title: "S - Initial Full Cleaning", total: 325, recurrence_frequency: null }])).toEqual([]);
  });
});
