// Gathers the numbers the AI CFO memo is written from (lib/cfoMemo.ts).
// Everything comes from the same helpers the app's own pages use (P&L,
// Job Costing, Recurring Revenue, Cash Flow Forecast), so the memo never
// disagrees with what those pages show. Each part is read on its own; a
// part that fails comes back as null instead of sinking the whole memo.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { loadMonthSnapshot } from "@/lib/monthClose";
import {
  fetchAllInvoiceCosts,
  filterRowsByRange,
  fetchCostBreakdownForInvoices,
  buildCategorySummaries,
  summarizeCategories,
  type InvoiceCostRow,
} from "@/lib/jobCostingSummary";
import { getRecurringRevenueSummary } from "@/lib/recurringRevenue";
import { loadCashFlowForecast } from "@/lib/cashFlowForecast";
import { phoenixDayBounds } from "@/lib/mileageLogic";
import { EXPENSE_CATEGORIES } from "@/app/(platform)/expenses/constants";
import { biggestMoves, monthLabel, monthStartEnd, pctChange, previousMonth, round2 } from "@/lib/cfoMemoLogic";

async function safe<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (error) {
    console.error("CFO facts part failed:", error);
    return null;
  }
}

async function jobCosting(allRows: InvoiceCostRow[], month: string) {
  const { start, end } = monthStartEnd(month);
  return jobCostingForRange(allRows, start, end);
}

// Job costing totals and cost breakdown for invoices issued start..end.
export async function jobCostingForRange(allRows: InvoiceCostRow[], start: string, end: string) {
  const rows = filterRowsByRange(allRows, start, end);
  const breakdowns = await fetchCostBreakdownForInvoices(rows);
  const categories = buildCategorySummaries(rows, breakdowns);
  const { totals, overallMargin } = summarizeCategories(categories);

  let labor = 0;
  let materials = 0;
  let equipment = 0;
  let processing = 0;
  let visits = 0;
  for (const b of breakdowns.values()) {
    labor += b.labor;
    materials += b.materials;
    equipment += b.equipment;
    processing += b.processingFee;
    visits += b.visitCount;
  }

  return {
    invoices: totals.invoices,
    invoicesMissingJobCosts: totals.unlogged,
    revenue: round2(totals.revenue),
    directCost: round2(totals.directCost),
    profitAfterDirectCosts: round2(totals.revenue - totals.directCost),
    marginPct: Math.round(overallMargin),
    costBreakdown: {
      labor: round2(labor),
      materialsAndFuel: round2(materials),
      equipment: round2(equipment),
      cardProcessing: round2(processing),
    },
    visitsCosted: visits,
    byService: categories
      .slice()
      .sort((a, b) => b.total_revenue - a.total_revenue)
      .slice(0, 6)
      .map((c) => ({
        service: c.service_category,
        jobs: c.invoice_count,
        revenue: round2(c.total_revenue),
        avgPerJob: round2(c.avg_revenue_per_job),
        marginPct: c.profit_margin_pct == null ? null : Math.round(c.profit_margin_pct),
      })),
  };
}

async function expensesByCategory(month: string): Promise<Record<string, number>> {
  const { start, end } = monthStartEnd(month);
  const { data, error } = await fetchAllRows<{
    category: string;
    amount: number | string;
    ledger_type: string | null;
  }>((from, to) =>
    supabaseServer
      .from("expenses")
      .select("category, amount, ledger_type")
      .gte("expense_date", start)
      .lte("expense_date", end)
      .order("id")
      .range(from, to)
  );
  if (error) throw new Error(error.message);
  const label = new Map<string, string>(EXPENSE_CATEGORIES.map((c) => [c.value as string, c.label]));
  const totals: Record<string, number> = {};
  for (const row of data) {
    if (row.ledger_type) continue;
    const key = label.get(row.category as string) ?? (row.category as string);
    totals[key] = round2((totals[key] ?? 0) + Number(row.amount ?? 0));
  }
  return totals;
}

async function completedVisits(month: string): Promise<number> {
  const { start, end } = monthStartEnd(month);
  return completedVisitsInRange(start, end);
}

export async function completedVisitsInRange(start: string, end: string): Promise<number> {
  const { count, error } = await supabaseServer
    .from("jobber_visits")
    .select("jobber_visit_id", { count: "exact", head: true })
    .gte("completed_at", phoenixDayBounds(start).startIso)
    .lt("completed_at", phoenixDayBounds(end).endIso);
  if (error) throw error;
  return count ?? 0;
}

async function autopayFailures(month: string) {
  const { start, end } = monthStartEnd(month);
  const { data, error } = await supabaseServer
    .from("autopay_charge_attempts")
    .select("invoice_id, succeeded")
    .gte("attempted_on", start)
    .lte("attempted_on", end)
    .eq("succeeded", false);
  if (error) throw error;
  return { failedCharges: (data ?? []).length, invoicesAffected: new Set((data ?? []).map((r) => r.invoice_id)).size };
}

export async function gatherCfoFacts(month: string) {
  const prev = previousMonth(month);

  const allInvoiceCosts = await safe(() => fetchAllInvoiceCosts());

  const [pnl, pnlPrev, costing, costingPrev, expenses, expensesPrev, visits, visitsPrev, recurring, cash, autopay] =
    await Promise.all([
      safe(() => loadMonthSnapshot(month)),
      safe(() => loadMonthSnapshot(prev)),
      allInvoiceCosts ? safe(() => jobCosting(allInvoiceCosts, month)) : Promise.resolve(null),
      allInvoiceCosts ? safe(() => jobCosting(allInvoiceCosts, prev)) : Promise.resolve(null),
      safe(() => expensesByCategory(month)),
      safe(() => expensesByCategory(prev)),
      safe(() => completedVisits(month)),
      safe(() => completedVisits(prev)),
      safe(() => getRecurringRevenueSummary(13)),
      safe(() => loadCashFlowForecast()),
      safe(() => autopayFailures(month)),
    ]);

  const recurringMonth = recurring?.months.find((m) => m.month === month) ?? null;
  const revenuePerVisit = pnl && visits ? round2(pnl.revenue / visits) : null;
  const revenuePerVisitPrev = pnlPrev && visitsPrev ? round2(pnlPrev.revenue / visitsPrev) : null;

  return {
    month: monthLabel(month),
    comparedTo: monthLabel(prev),
    profitAndLoss: pnl && {
      revenue: round2(pnl.revenue),
      costOfService: round2(pnl.costOfService),
      payroll: round2(pnl.payroll),
      operatingExpenses: round2(pnl.operatingExpenses),
      fixedOverhead: round2(pnl.overhead),
      netProfit: round2(pnl.netProfit),
      netMarginPct: pnl.revenue ? Math.round((pnl.netProfit / pnl.revenue) * 100) : null,
      invoices: pnl.invoiceCount,
    },
    profitAndLossLastMonth: pnlPrev && {
      revenue: round2(pnlPrev.revenue),
      netProfit: round2(pnlPrev.netProfit),
      netMarginPct: pnlPrev.revenue ? Math.round((pnlPrev.netProfit / pnlPrev.revenue) * 100) : null,
    },
    changeVsLastMonth: pnl && pnlPrev && {
      revenuePct: pctChange(pnlPrev.revenue, pnl.revenue),
      netProfitDollars: round2(pnl.netProfit - pnlPrev.netProfit),
    },
    visits: { completed: visits, completedLastMonth: visitsPrev, revenuePerVisit, revenuePerVisitLastMonth: revenuePerVisitPrev },
    jobCosting: costing,
    jobCostingLastMonth: costingPrev && {
      marginPct: costingPrev.marginPct,
      costBreakdown: costingPrev.costBreakdown,
      visitsCosted: costingPrev.visitsCosted,
    },
    expenseCategoryChanges: expenses && expensesPrev ? biggestMoves(expensesPrev, expenses) : null,
    recurringCustomers: recurring && {
      monthlyRecurringRevenueNow: round2(recurring.currentMrr),
      activeRecurringJobs: recurring.activeRecurringJobs,
      thisMonth: recurringMonth && {
        newMonthlyRecurring: round2(recurringMonth.newMrr),
        lostMonthlyRecurring: recurringMonth.lostTracked ? round2(recurringMonth.lostMrr) : null,
      },
    },
    cash: cash && {
      cashInBank: cash.startingCash == null ? null : round2(cash.startingCash),
      cashAsOf: cash.balanceAsOf,
      owedByCustomers: round2(cash.openInvoiceTotal),
      openInvoices: cash.openInvoiceCount,
      atRiskInvoices: cash.forecast.atRiskInvoices,
      atRiskAmount: round2(cash.forecast.atRiskAmount),
      lowestProjectedWeek: cash.forecast.lowWeek && {
        weekOf: cash.forecast.lowWeek.startDate,
        expectedEndingCash:
          cash.forecast.lowWeek.expectedEnd == null ? null : round2(cash.forecast.lowWeek.expectedEnd),
      },
    },
    autopay,
  };
}

export type CfoFacts = Awaited<ReturnType<typeof gatherCfoFacts>>;
