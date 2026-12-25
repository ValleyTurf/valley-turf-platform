// Today's numbers the what-if planner starts from: the last 3 full months
// averaged (P&L, job costing, completed visits, job timers), plus
// recurring revenue per customer and cash in the bank. Same helpers as
// the P&L / Job Costing / Cash Flow pages and the CFO memo.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { loadMonthSnapshot } from "@/lib/monthClose";
import { fetchAllInvoiceCosts } from "@/lib/jobCostingSummary";
import { getRecurringRevenueSummary } from "@/lib/recurringRevenue";
import { loadCashFlowForecast } from "@/lib/cashFlowForecast";
import { phoenixDayBounds } from "@/lib/mileageLogic";
import { selectByIds } from "@/lib/selectByIds";
import { completedVisitsInRange, jobCostingForRange } from "@/lib/cfoFacts";
import { monthStartEnd, previousMonth } from "@/lib/cfoMemoLogic";
import { round2, type Baseline } from "@/lib/whatIfLogic";

async function avgCrewHoursPerVisit(start: string, end: string): Promise<number | null> {
  const { data: visits } = await fetchAllRows<{ jobber_visit_id: string }>((from, to) =>
    supabaseServer
      .from("jobber_visits")
      .select("jobber_visit_id")
      .gte("completed_at", phoenixDayBounds(start).startIso)
      .lt("completed_at", phoenixDayBounds(end).endIso)
      .order("jobber_visit_id")
      .range(from, to)
  );
  const ids = visits.map((v) => v.jobber_visit_id);
  if (ids.length === 0) return null;

  const { rows } = await selectByIds<{ jobber_visit_id: string; started_at: string; stopped_at: string | null }>(
    "visit_time_logs",
    "jobber_visit_id, started_at, stopped_at",
    "jobber_visit_id",
    ids
  );
  const minutesByVisit = new Map<string, number>();
  for (const r of rows) {
    if (!r.stopped_at) continue;
    const ms = new Date(r.stopped_at).getTime() - new Date(r.started_at).getTime();
    if (!(ms > 0)) continue;
    minutesByVisit.set(r.jobber_visit_id, (minutesByVisit.get(r.jobber_visit_id) ?? 0) + ms / 60000);
  }
  if (minutesByVisit.size === 0) return null;
  const total = [...minutesByVisit.values()].reduce((a, b) => a + b, 0);
  return round2(total / minutesByVisit.size / 60);
}

export async function loadWhatIfBaseline(todayPhoenix: string): Promise<Baseline> {
  const m3 = previousMonth(todayPhoenix.slice(0, 7));
  const m2 = previousMonth(m3);
  const m1 = previousMonth(m2);
  const months = [m1, m2, m3];
  const start = monthStartEnd(m1).start;
  const end = monthStartEnd(m3).end;

  const [snapshots, allCosts, visits, hours, recurring, cash] = await Promise.all([
    Promise.all(months.map((m) => loadMonthSnapshot(m))),
    fetchAllInvoiceCosts(),
    completedVisitsInRange(start, end),
    avgCrewHoursPerVisit(start, end).catch(() => null),
    getRecurringRevenueSummary(3).catch(() => null),
    loadCashFlowForecast().catch(() => null),
  ]);

  const costing = await jobCostingForRange(allCosts, start, end);
  const n = months.length;
  const revenue = snapshots.reduce((s, x) => s + x.revenue, 0) / n;
  const net = snapshots.reduce((s, x) => s + x.netProfit, 0) / n;
  const costed = Math.max(costing.visitsCosted, 1);

  return {
    months,
    monthlyRevenue: round2(revenue),
    monthlyNetProfit: round2(net),
    monthlyVisits: round2(visits / n),
    revenuePerVisit: visits > 0 ? round2((revenue * n) / visits) : 0,
    laborPerVisit: round2(costing.costBreakdown.labor / costed),
    fuelAndMaterialsPerVisit: round2(costing.costBreakdown.materialsAndFuel / costed),
    equipmentPerVisit: round2(costing.costBreakdown.equipment / costed),
    processingPerVisit: round2(costing.costBreakdown.cardProcessing / costed),
    avgHoursPerVisit: hours,
    recurringRevenuePerCustomer:
      recurring && recurring.activeRecurringJobs > 0 ? round2(recurring.currentMrr / recurring.activeRecurringJobs) : null,
    cashInBank: cash?.startingCash == null ? null : round2(cash.startingCash),
    invoicesMissingCosts: costing.invoicesMissingJobCosts,
  };
}
