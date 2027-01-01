// Supabase I/O for tip attribution — the pure join/split logic
// (attributeTips) now lives in lib/tipAttribution.ts, split out so it
// can be unit-tested without tripping the server-only guard below. See
// that file's header comment for the full "why a separate file"
// explanation and for the attribution rules themselves.
//
// Re-exports attributeTips and its types so existing imports of
// "@/lib/tips" (app/(platform)/timeclock/page.tsx,
// app/(platform)/timecards/page.tsx) don't need to change.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import {
  attributeTips,
  type TippedPayment,
  type TippedVisit,
  type VisitAssignment,
  type TipOverrides,
  type TipsByUserAndDay,
} from "@/lib/tipAttribution";
import { selectByIds } from "@/lib/selectByIds";

export {
  attributeTips,
  type TippedPayment,
  type TippedVisit,
  type VisitAssignment,
  type TipJobBreakdown,
  type UserDailyTip,
  type TipsByUserAndDay,
} from "@/lib/tipAttribution";

type TipInputs = {
  payments: (TippedPayment & { jobber_payment_id: string })[];
  visits: TippedVisit[];
  assignments: VisitAssignment[];
  overrides: TipOverrides;
};

// Attribution is keyed off the payment's own date (see
// lib/tipAttribution.ts's header comment for why), so the payments
// query only needs the period's own bounds -- no lookback window
// needed: a job worked long before this period but paid (and tipped)
// within it is found by jobber_visits having no date filter at all
// below, not by widening this query.
//
// Ids are looked up in batches (selectByIds) because the year-end tip
// report asks for a whole year at once. Throws on a failed read: a tip
// quietly missing from someone's pay is worse than an error.
export async function loadTipInputs(startDate: string, endDate: string): Promise<TipInputs> {
  const payments: TipInputs["payments"] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabaseServer
      .from("jobber_payments")
      .select("jobber_payment_id, jobber_invoice_id, tip_amount, payment_date")
      .gt("tip_amount", 0)
      .or("transaction_status.is.null,transaction_status.not.ilike.%refund%")
      .gte("payment_date", startDate)
      .lte("payment_date", endDate)
      .order("jobber_payment_id", { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(`Could not load tips: ${error.message}`);
    payments.push(
      ...((data ?? []) as TipInputs["payments"]).map((p) => ({ ...p, tip_amount: Number(p.tip_amount) }))
    );
    if ((data ?? []).length < 1000) break;
  }
  if (payments.length === 0) {
    return { payments, visits: [], assignments: [], overrides: new Map() };
  }

  const [visitsResult, overrideResult] = await Promise.all([
    selectByIds<TippedVisit>(
      "jobber_visits",
      "jobber_visit_id, jobber_invoice_id, job_number, start_at, completed_at",
      "jobber_invoice_id",
      payments.map((p) => p.jobber_invoice_id)
    ),
    // Missing table (migration 149 not run yet) just means no hand-set tips.
    selectByIds<{ jobber_payment_id: string; user_id: string }>(
      "tip_assignments",
      "jobber_payment_id, user_id",
      "jobber_payment_id",
      payments.map((p) => p.jobber_payment_id)
    ),
  ]);
  if (visitsResult.error) throw new Error(`Could not load visits for tips: ${visitsResult.error}`);

  const assignmentsResult = await selectByIds<VisitAssignment>(
    "visit_assignments",
    "jobber_visit_id, assigned_user_id",
    "jobber_visit_id",
    visitsResult.rows.map((v) => v.jobber_visit_id)
  );
  if (assignmentsResult.error) throw new Error(`Could not load crew for tips: ${assignmentsResult.error}`);

  const overrides: TipOverrides = new Map();
  for (const row of overrideResult.rows) {
    overrides.set(row.jobber_payment_id, [...(overrides.get(row.jobber_payment_id) ?? []), row.user_id]);
  }

  return { payments, visits: visitsResult.rows, assignments: assignmentsResult.rows, overrides };
}

export async function getTipsByUserAndDay(
  periodStartDate: string,
  periodEndDate: string
): Promise<TipsByUserAndDay> {
  const { payments, visits, assignments, overrides } = await loadTipInputs(periodStartDate, periodEndDate);
  return attributeTips(payments, visits, assignments, periodStartDate, periodEndDate, overrides);
}

// The same split, plus the tips that belong to nobody yet (counted one
// payment at a time, so the two can never disagree).
export async function getTipsForPayroll(startDate: string, endDate: string) {
  const { payments, visits, assignments, overrides } = await loadTipInputs(startDate, endDate);
  const nobody = payments.filter((payment) => attributeTips([payment], visits, assignments, startDate, endDate, overrides).size === 0);
  return {
    byUser: attributeTips(payments, visits, assignments, startDate, endDate, overrides),
    nobodyCount: nobody.length,
    nobodyTotal: nobody.reduce((total, payment) => total + payment.tip_amount, 0),
  };
}
