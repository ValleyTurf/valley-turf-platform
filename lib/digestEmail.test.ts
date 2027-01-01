import { describe, expect, it } from "vitest";
import { buildDigestEmail, DIGEST_KEYS } from "@/lib/digestEmail";
import type { DailyDigestData } from "@/lib/notifications";

const empty = { count: 0, sample: [] };
const KEYS: Record<keyof DailyDigestData, true> = {
  unloggedJobCosts: true, visitsMissingPhotos: true, lowRatings: true, quotesApprovedNotScheduled: true, openShifts: true, openTimers: true, unpaidInvoices: true,
  remindersGoingOutToday: true, scheduleGaps: true, pageErrors: true, failedAutopayCharges: true, failedTexts: true, waitingReplies: true, waitingLeads: true,
  unfinishedQuotes: true, monthAheadChargesTomorrow: true, skippedInvoicedVisits: true, truckService: true, autoInvoiced: true, autoInvoiceSkipped: true, unsentQuotes: true, dueTasks: true,
};
const digest = (changes: Partial<DailyDigestData>): DailyDigestData =>
  ({ ...Object.fromEntries(Object.keys(KEYS).map((key) => [key, empty])), unpaidInvoices: { ...empty, totalAmount: 0 }, ...changes }) as DailyDigestData;

describe("buildDigestEmail", () => {
  it("has a place for everything the digest counts", () => {
    expect([...DIGEST_KEYS].sort()).toEqual(Object.keys(KEYS).sort());
  });
  it("shows only what has something in it, most urgent first", () => {
    const { subject, html } = buildDigestEmail(
      digest({
        visitsMissingPhotos: { count: 1, sample: ["Pat Sample -- Full Cleaning"] },
        unpaidInvoices: { count: 2, sample: ["Lee Tester -- Invoice 12, $200.00, due Dec 26"], totalAmount: 350 },
      }),
      "Friday, January 1"
    );
    expect(subject).toBe("2 things need you: Friday, January 1");
    expect(html.indexOf("Unpaid invoices")).toBeLessThan(html.indexOf("Visits with no photos"));
    expect(html).toContain("2, $350");
    expect(html).toContain("1 more");
    expect(html).toContain("Pat Sample, Full Cleaning");
    expect(html).not.toMatch(/Tasks due|Truck|Good to know/);
  });
  it("says so when it's only good to know", () => {
    const { subject, html } = buildDigestEmail(digest({ remindersGoingOutToday: { count: 1, sample: ["<b>Jo</b>"] } }), "Friday, January 1");
    expect(subject).toBe("Nothing needs you today: Friday, January 1");
    expect(html).toContain("&lt;b&gt;Jo");
  });
});
