import { describe, expect, it } from "vitest";
import {
  CADENCE_INTERVAL_DAYS,
  cadenceCategoryFor,
  churnReasonLabel,
  deactivationThresholdDays,
  endedPlans,
  isChurnReason,
  isDeactivationCandidate,
  isReasonLogged,
  planNeedsReason,
  type RecurringJob,
} from "./deactivation";

describe("cadenceCategoryFor", () => {
  it("maps known category labels", () => {
    expect(cadenceCategoryFor("Monthly Maintenance")).toBe("monthly");
    expect(cadenceCategoryFor("Quarterly Cleaning")).toBe("quarterly");
    expect(cadenceCategoryFor("Bimonthly Cleaning")).toBe("bimonthly");
    expect(cadenceCategoryFor("Semi-Annual Cleaning")).toBe("semiannual");
  });

  it("falls back to other for unknown or null categories", () => {
    expect(cadenceCategoryFor("Something Else")).toBe("other");
    expect(cadenceCategoryFor(null)).toBe("other");
  });
});

describe("deactivationThresholdDays", () => {
  it("is 2x the expected interval per category", () => {
    expect(deactivationThresholdDays("monthly")).toBe(60);
    expect(deactivationThresholdDays("quarterly")).toBe(180);
    expect(deactivationThresholdDays("bimonthly")).toBe(120);
    expect(deactivationThresholdDays("semiannual")).toBe(360);
    expect(deactivationThresholdDays("other")).toBe(180);
  });

  it("matches CADENCE_INTERVAL_DAYS times two for every category", () => {
    for (const category of Object.keys(
      CADENCE_INTERVAL_DAYS
    ) as (keyof typeof CADENCE_INTERVAL_DAYS)[]) {
      expect(deactivationThresholdDays(category)).toBe(
        CADENCE_INTERVAL_DAYS[category] * 2
      );
    }
  });
});

describe("isDeactivationCandidate", () => {
  it("flags a monthly customer well past their expected cadence", () => {
    expect(
      isDeactivationCandidate({
        invoiceCount: 12,
        daysSinceLastInvoice: 70,
        isRecurring: true,
        cadenceCategory: "monthly",
        isLogged: false,
      })
    ).toBe(true);
  });

  it("does not flag a semi-annual customer who is simply mid-cycle", () => {
    expect(
      isDeactivationCandidate({
        invoiceCount: 4,
        daysSinceLastInvoice: 100,
        isRecurring: true,
        cadenceCategory: "semiannual",
        isLogged: false,
      })
    ).toBe(false);
  });

  it("flags a semi-annual customer well past their expected cadence", () => {
    expect(
      isDeactivationCandidate({
        invoiceCount: 4,
        daysSinceLastInvoice: 400,
        isRecurring: true,
        cadenceCategory: "semiannual",
        isLogged: false,
      })
    ).toBe(true);
  });

  it("ignores non-recurring customers", () => {
    expect(
      isDeactivationCandidate({
        invoiceCount: 12,
        daysSinceLastInvoice: 400,
        isRecurring: false,
        cadenceCategory: "monthly",
        isLogged: false,
      })
    ).toBe(false);
  });

  it("ignores customers already logged", () => {
    expect(
      isDeactivationCandidate({
        invoiceCount: 12,
        daysSinceLastInvoice: 400,
        isRecurring: true,
        cadenceCategory: "monthly",
        isLogged: true,
      })
    ).toBe(false);
  });

  it("ignores customers with no invoices", () => {
    expect(
      isDeactivationCandidate({
        invoiceCount: 0,
        daysSinceLastInvoice: null,
        isRecurring: true,
        cadenceCategory: "monthly",
        isLogged: false,
      })
    ).toBe(false);
  });

  it("ignores customers with only a single invoice, even well past threshold", () => {
    // A single invoice that happened to get tagged under a recurring
    // service category was never actually a recurring customer in
    // practice -- nothing to have "gone quiet" from.
    expect(
      isDeactivationCandidate({
        invoiceCount: 1,
        daysSinceLastInvoice: 400,
        isRecurring: true,
        cadenceCategory: "monthly",
        isLogged: false,
      })
    ).toBe(false);
  });

  it("flags a customer with exactly 2 invoices", () => {
    expect(
      isDeactivationCandidate({
        invoiceCount: 2,
        daysSinceLastInvoice: 400,
        isRecurring: true,
        cadenceCategory: "monthly",
        isLogged: false,
      })
    ).toBe(true);
  });

  it("ignores customers with a null days-since-last-invoice", () => {
    expect(
      isDeactivationCandidate({
        invoiceCount: 3,
        daysSinceLastInvoice: null,
        isRecurring: true,
        cadenceCategory: "monthly",
        isLogged: false,
      })
    ).toBe(false);
  });

  it("is exclusive at the exact threshold boundary", () => {
    expect(
      isDeactivationCandidate({
        invoiceCount: 5,
        daysSinceLastInvoice: 59,
        isRecurring: true,
        cadenceCategory: "monthly",
        isLogged: false,
      })
    ).toBe(false);

    expect(
      isDeactivationCandidate({
        invoiceCount: 5,
        daysSinceLastInvoice: 60,
        isRecurring: true,
        cadenceCategory: "monthly",
        isLogged: false,
      })
    ).toBe(true);
  });
});

describe("isChurnReason", () => {
  it("accepts every value in CHURN_REASONS", () => {
    expect(isChurnReason("moved")).toBe(true);
    expect(isChurnReason("price")).toBe(true);
    expect(isChurnReason("service_issues")).toBe(true);
    expect(isChurnReason("switched_providers")).toBe(true);
    expect(isChurnReason("seasonal")).toBe(true);
    expect(isChurnReason("unresponsive")).toBe(true);
    expect(isChurnReason("not_a_cancel")).toBe(true);
    expect(isChurnReason("other")).toBe(true);
  });

  it("rejects unknown values, including the retired canceled_permanently", () => {
    expect(isChurnReason("canceled_permanently")).toBe(false);
    expect(isChurnReason("not_a_real_reason")).toBe(false);
    expect(isChurnReason("")).toBe(false);
  });
});

describe("churnReasonLabel", () => {
  it("returns the human label for known reasons", () => {
    expect(churnReasonLabel("service_issues")).toBe("Service Issues");
    expect(churnReasonLabel("unresponsive")).toBe(
      "Unresponsive / No Reason Given"
    );
  });

  it("falls back to the raw value for unknown reasons", () => {
    expect(churnReasonLabel("mystery_reason")).toBe("mystery_reason");
  });
});

describe("plans that ended", () => {
  const job = (over: Partial<RecurringJob>): RecurringJob => ({
    jobber_client_id: "a",
    job_status: "archived",
    recurrence_cancelled_at: null,
    completed_at: null,
    ...over,
  });

  it("uses the last plan to close, and skips anyone with one still open", () => {
    const plans = endedPlans([
      job({ completed_at: "2026-03-19T22:48:15+00:00" }),
      job({ completed_at: "2026-08-21T04:36:28+00:00" }),
      job({ jobber_client_id: "switched", completed_at: "2026-05-01T00:00:00+00:00" }),
      job({ jobber_client_id: "switched", job_status: "upcoming" }),
      job({ jobber_client_id: "undated" }),
    ]);
    expect(plans.get("a")).toEqual({ endedAt: "2026-08-21T04:36:28+00:00", canceled: false });
    expect(plans.has("switched")).toBe(false);
    expect(plans.get("undated")).toEqual({ endedAt: null, canceled: false });
  });

  it("asks again when 'still active' was picked before they canceled", () => {
    const plan = { endedAt: "2026-09-28T02:38:56+00:00", canceled: true };
    expect(isReasonLogged({ reason: "not_a_cancel", excluded_at: "2026-08-29T00:00:00+00:00" }, plan)).toBe(false);
    expect(isReasonLogged({ reason: "not_a_cancel", excluded_at: "2026-10-29T00:00:00+00:00" }, plan)).toBe(true);
    expect(isReasonLogged({ reason: "price", excluded_at: "2026-08-29T00:00:00+00:00" }, plan)).toBe(true);
    expect(isReasonLogged({ reason: "not_a_cancel", excluded_at: "2026-08-29T00:00:00+00:00" }, undefined)).toBe(true);
    expect(isReasonLogged(undefined, plan)).toBe(false);
  });

  it("lists them right away, but not a single visit that was never a plan", () => {
    expect(planNeedsReason({ endedAt: null, canceled: false }, 8, false)).toBe(true);
    expect(planNeedsReason({ endedAt: null, canceled: true }, 1, false)).toBe(true);
    expect(planNeedsReason({ endedAt: null, canceled: false }, 1, false)).toBe(false);
    expect(planNeedsReason({ endedAt: null, canceled: true }, 8, true)).toBe(false);
    expect(planNeedsReason(undefined, 8, false)).toBe(false);
  });
});
