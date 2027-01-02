export const dynamic = "force-dynamic";
export const revalidate = 0;

import { Suspense } from "react";
import { PageHeader, buttonClass } from "@/app/components/ui";
import { getCurrentUser } from "@/lib/currentUser";
import CashBox from "./CashBox";
import { SectionTabs } from "@/app/components/Cards";
import Link from "@/app/components/Link";
import { phoenixToday } from "@/lib/phoenixDate";
import { supabaseServer } from "@/lib/supabase-server";
import { fetchOverheadCosts, calculateOverheadForRange } from "@/lib/overhead";
import { EXPENSE_CATEGORIES, expenseCategoryLabel } from "../../expenses/constants";
import { formatCurrency, toNumber } from "@/lib/format";

// First cut of the Profit & Loss report (Ryan, 2026-10-04 -- phase 3 of
// the native expense/P&L build). Deliberately scoped:
//
// Revenue -- same source Revenue's own dashboard trusts
// (invoice_financials.invoice_total, the view that already unifies
// native and Jobber-sourced invoices), not the separate
// monthly_financials view -- that view was never actually read by any
// app code (confirmed via a repo-wide search before building this), so
// there's no guarantee it's been kept correct the same way
// invoice_financials has.
//
// Fixed Overhead -- calculateOverheadForRange, extracted into
// lib/overhead.ts out of this exact file's Revenue dashboard rather than
// re-derived, so this page can never silently disagree with Revenue's
// own net-profit figure on the overhead piece.
//
// Logged Expenses -- the new `expenses` table (migration
// 087_add_expenses.sql), grouped by category. Still phase 1 of that
// table: manual entry only, no bank feed.
//
// Deliberately NOT included yet: per-job direct costs (materials/labor
// from Job Costing Analytics) -- that view's own direct_cost column is
// flagged unreliable by Job Costing Analytics' own code (it recomputes
// from a separate cost-breakdown fetch instead of trusting the view),
// and folding that in properly means reusing that same reliable
// calculation, not re-deriving a third version of it here. So this
// page's Net Profit will not match Job Costing Analytics' estimated
// profit -- the gap is exactly the labor/materials piece, called out
// in the page's own caveat box below rather than left for Ryan to
// notice and wonder about.
type InvoiceRow = {
  issue_date: string | null;
  invoice_total: number | string;
};

type ExpenseRow = {
  expense_date: string;
  amount: number | string;
  category: string;
};

type MonthBucket = {
  key: string; // "YYYY-MM"
  label: string;
  start: string; // "YYYY-MM-DD"
  end: string; // "YYYY-MM-DD", inclusive
};

// Every month of one calendar year, through today for the year we're in
// (Ryan, 2026-10-05). Years go back to the first full one in this app.
const FIRST_YEAR = 2026;

function buildMonthBuckets(year: number): MonthBucket[] {
  const buckets: MonthBucket[] = [];
  const today = new Date(`${phoenixToday()}T12:00:00`);
  const isThisYear = year === today.getFullYear();
  const last = isThisYear ? today.getMonth() : 11;

  for (let month = 0; month <= last; month++) {
    const monthStart = new Date(year, month, 1);
    const isCurrentMonth = isThisYear && month === last;
    const monthEndExclusive = new Date(
      monthStart.getFullYear(),
      monthStart.getMonth() + 1,
      1
    );
    // Current (in-progress) month only counts through today, same
    // "don't count days that haven't happened yet" reasoning
    // calculateOverheadForRange already applies to overhead.
    const end = isCurrentMonth
      ? today
      : new Date(monthEndExclusive.getTime() - 86_400_000);

    const key = `${monthStart.getFullYear()}-${String(
      monthStart.getMonth() + 1
    ).padStart(2, "0")}`;

    buckets.push({
      key,
      label: monthStart.toLocaleDateString("en-US", {
        month: "short",
        year: "numeric",
      }),
      start: monthStart.toISOString().slice(0, 10),
      end: end.toISOString().slice(0, 10),
    });
  }

  return buckets;
}

async function fetchInvoiceRevenue(
  startDate: string,
  endDate: string
): Promise<InvoiceRow[]> {
  const pageSize = 1000;
  const rows: InvoiceRow[] = [];

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabaseServer
      .from("invoice_financials")
      .select("issue_date, invoice_total")
      .gte("issue_date", startDate)
      .lte("issue_date", endDate)
      .not("jobber_client_id", "is", null)
      .order("jobber_invoice_id")
      .range(from, from + pageSize - 1);

    if (error) throw error;

    const batch = (data ?? []) as InvoiceRow[];
    rows.push(...batch);

    if (batch.length < pageSize) break;
  }

  return rows;
}

async function fetchExpenseRows(
  startDate: string,
  endDate: string
): Promise<ExpenseRow[]> {
  // Paginated the same way fetchInvoiceRevenue above is, and for the
  // same reason: this is queried once for the whole year-to-date range,
  // and Postgrest caps a single response at 1000 rows regardless of how
  // many actually match. A one-shot query here silently truncated the
  // year (confirmed 2026-11-02: 1599 real rows, only 1000 returned),
  // which meant whichever rows landed past that cut -- Ryan saw it as
  // October's Logged Expenses reading $1,812 on this page's table
  // against the real $3,237 on October's own drill-down, which queries
  // that one month directly and was never affected.
  //
  // .is("ledger_type", null) excludes journal entries (migration 096) --
  // owner draws, loan payments, transfers, and owner contributions
  // aren't real business expenses, so they can't be allowed to lower
  // netProfit here just because they share this table.
  const pageSize = 1000;
  const rows: ExpenseRow[] = [];

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabaseServer
      .from("expenses")
      .select("expense_date, amount, category")
      .gte("expense_date", startDate)
      .lte("expense_date", endDate)
      .is("ledger_type", null)
      .order("id")
      .range(from, from + pageSize - 1);

    if (error) throw error;

    const batch = (data ?? []) as ExpenseRow[];
    rows.push(...batch);

    if (batch.length < pageSize) break;
  }

  return rows;
}

// Typed as plain string -> group rather than ExpenseCategory -> group so
// .get() can take expense_date rows straight from Supabase (typed as a
// bare string, since Postgres doesn't enforce the same literal union
// the app's CHECK constraint does) without a cast at every call site.
const CATEGORY_GROUP = new Map<string, "cogs" | "payroll" | "opex">(
  EXPENSE_CATEGORIES.map((c) => [c.value, c.group])
);

export default async function ProfitAndLossPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const currentYear = Number(phoenixToday().slice(0, 4));
  const years = Array.from({ length: currentYear - FIRST_YEAR + 1 }, (_, i) => currentYear - i);
  const asked = Number((await searchParams).year);
  const year = years.includes(asked) ? asked : currentYear;
  const months = buildMonthBuckets(year);
  const rangeStart = months[0].start;
  const rangeEnd = months[months.length - 1].end;

  const [user, overheadCosts, invoiceRows, expenseRows] = await Promise.all([
    getCurrentUser(),
    fetchOverheadCosts(),
    fetchInvoiceRevenue(rangeStart, rangeEnd),
    fetchExpenseRows(rangeStart, rangeEnd),
  ]);

  const monthRows = months.map((month) => {
    const revenue = invoiceRows
      .filter(
        (row) =>
          row.issue_date &&
          row.issue_date >= month.start &&
          row.issue_date <= month.end
      )
      .reduce((sum, row) => sum + toNumber(row.invoice_total), 0);

    const overhead = calculateOverheadForRange(
      overheadCosts,
      month.start,
      month.end
    );

    const monthExpenses = expenseRows.filter(
      (row) => row.expense_date >= month.start && row.expense_date <= month.end
    );

    const expensesByGroup = { cogs: 0, payroll: 0, opex: 0 };
    for (const row of monthExpenses) {
      const group = CATEGORY_GROUP.get(row.category) ?? "opex";
      expensesByGroup[group] += toNumber(row.amount);
    }

    const totalLoggedExpenses =
      expensesByGroup.cogs + expensesByGroup.payroll + expensesByGroup.opex;

    const netProfit = revenue - overhead - totalLoggedExpenses;

    return {
      ...month,
      revenue,
      overhead,
      expensesByGroup,
      totalLoggedExpenses,
      netProfit,
    };
  });

  const yearToDate = monthRows.reduce(
    (totals, row) => ({
      revenue: totals.revenue + row.revenue,
      overhead: totals.overhead + row.overhead,
      totalLoggedExpenses: totals.totalLoggedExpenses + row.totalLoggedExpenses,
      netProfit: totals.netProfit + row.netProfit,
    }),
    { revenue: 0, overhead: 0, totalLoggedExpenses: 0, netProfit: 0 }
  );

  // Overhead has come from Expenses since 2026, so this column is empty.
  const hasOverhead = yearToDate.overhead > 0;

  const currentMonthExpenses = expenseRows.filter(
    (row) =>
      row.expense_date >= months[months.length - 1].start &&
      row.expense_date <= months[months.length - 1].end
  );

  const currentMonthByCategory = new Map<string, number>();
  for (const row of currentMonthExpenses) {
    currentMonthByCategory.set(
      row.category,
      (currentMonthByCategory.get(row.category) ?? 0) + toNumber(row.amount)
    );
  }

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-[1800px]">
        <PageHeader
          kicker="Financial"
          title="Profit & Loss"
          actions={
            <>
              {/* Needs the Anthropic key to write anything; hidden until it's
                  set (Ryan, 2026-12-31). */}
              {process.env.ANTHROPIC_API_KEY && (
                <Link href="/revenue/cfo-memo" className={buttonClass("secondary")}>
                  CFO Memo
                </Link>
              )}
              <Link href="/revenue/year-end" className={buttonClass("secondary")}>
                Year-End Books
              </Link>
              <Link href="/revenue/tax-package" className={buttonClass("secondary")}>
                Tax Package
              </Link>
              {user?.role !== "staff" && (
                <Link href="/revenue/what-if" className={buttonClass("secondary")}>
                  What-If Planner
                </Link>
              )}
              <Link href="/expenses" className={buttonClass("primary")}>
                Log an Expense
              </Link>
            </>
          }
        />

        <section className="mt-4 rounded-2xl bg-white p-4 shadow sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold">{year} Month by Month</h2>
            {years.length > 1 && (
              <SectionTabs options={years.map((option) => ({ label: String(option), href: `/revenue/profit-loss?year=${option}`, on: option === year }))} />
            )}
          </div>

          <table className="mt-3 w-full text-[13px] tabular-nums sm:text-sm">
            <thead>
              <tr className="bg-[#f7f6f1] text-left text-[10px] font-bold uppercase tracking-[0.06em] text-[#6b705c] sm:text-[11px]">
                <th className="px-1.5 py-2 sm:px-2.5">Month</th>
                <th className="px-1.5 py-2 sm:px-2.5 text-right">Revenue</th>
                {hasOverhead && <th className="px-1.5 py-2 sm:px-2.5 text-right">Fixed Overhead</th>}
                <th className="px-1.5 py-2 sm:px-2.5 text-right">Expenses</th>
                <th className="px-1.5 py-2 sm:px-2.5 text-right">Net Profit</th>
              </tr>
            </thead>
            <tbody>
              {monthRows.map((row) => (
                <tr key={row.key} className="border-b border-[#f0eee4]">
                  <td className="px-1.5 py-2 sm:px-2.5 font-semibold">
                    <Link
                      href={`/revenue/profit-loss/${row.key}`}
                      className="text-[#174734] underline decoration-[#d4af37] decoration-2 underline-offset-2 hover:text-[#226246]"
                    >
                      {row.label}
                    </Link>
                  </td>
                  <td className="px-1.5 py-2 sm:px-2.5 text-right">
                    {formatCurrency(row.revenue)}
                  </td>
                  {hasOverhead && (
                    <td className="px-1.5 py-2 sm:px-2.5 text-right text-[#6b705c]">
                      {formatCurrency(row.overhead)}
                    </td>
                  )}
                  <td className="px-1.5 py-2 sm:px-2.5 text-right text-[#6b705c]">
                    {formatCurrency(row.totalLoggedExpenses)}
                  </td>
                  <td
                    className={`px-1.5 py-2 sm:px-2.5 text-right font-bold ${
                      row.netProfit < 0 ? "text-red-700" : "text-[#174734]"
                    }`}
                  >
                    {formatCurrency(row.netProfit)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-[#174734]/20 bg-[#f7f6f1] text-sm font-bold">
                <td className="px-1.5 py-2.5 sm:px-2.5 text-[#174734]">
                  {year === currentYear ? `${year} So Far` : `${year} Total`}
                </td>
                <td className="px-1.5 py-2.5 sm:px-2.5 text-right text-[#174734]">
                  {formatCurrency(yearToDate.revenue)}
                </td>
                {hasOverhead && (
                  <td className="px-1.5 py-2.5 sm:px-2.5 text-right text-[#6b705c]">
                    {formatCurrency(yearToDate.overhead)}
                  </td>
                )}
                <td className="px-1.5 py-2.5 sm:px-2.5 text-right text-[#6b705c]">
                  {formatCurrency(yearToDate.totalLoggedExpenses)}
                </td>
                <td
                  className={`px-1.5 py-2.5 sm:px-2.5 text-right ${
                    yearToDate.netProfit < 0 ? "text-red-700" : "text-[#174734]"
                  }`}
                >
                  {formatCurrency(yearToDate.netProfit)}
                </td>
              </tr>
            </tfoot>
          </table>
        </section>

        <Suspense fallback={<div className="mt-4 h-96 rounded-2xl bg-white shadow" />}>
          <CashBox />
        </Suspense>

        <section className="mt-4 rounded-2xl bg-white p-4 shadow sm:p-5">
          <h2 className="text-lg font-bold">
            {months[months.length - 1].label} Expenses by Category
          </h2>

          {currentMonthByCategory.size === 0 ? (
            <p className="mt-4 rounded-xl bg-[#f7f6f1] px-3 py-2 text-sm text-[#6b705c]">
              Nothing logged for this month yet.
            </p>
          ) : (
            <div className="mt-4 flex flex-wrap gap-3">
              {Array.from(currentMonthByCategory.entries()).map(
                ([category, amount]) => (
                  <div
                    key={category}
                    className="rounded-xl bg-[#f7f6f1] px-4 py-3"
                  >
                    <p className="text-xs text-[#6b705c]">
                      {expenseCategoryLabel(category)}
                    </p>
                    <p className="text-sm font-bold">
                      {formatCurrency(amount)}
                    </p>
                  </div>
                )
              )}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
