export const dynamic = "force-dynamic";
export const revalidate = 0;

import { Suspense } from "react";
import Link from "@/app/components/Link";
import { phoenixToday } from "@/lib/phoenixDate";
import { supabaseServer } from "@/lib/supabase-server";
import { Fold } from "@/app/components/Cards";
import BankAccounts, { BankAccountsLoading } from "./BankAccounts";
import AddExpenseForm from "./AddExpenseForm";
import ExpenseList from "./ExpenseList";
import MonthPicker from "./MonthPicker";
import ExpenseRowItem, { type ExpenseRow } from "./ExpenseRowItem";
import RecurringChargesSection from "./RecurringChargesSection";
import { fetchRecurringCharges, checkRecurringCharges } from "@/lib/recurringCharges";
import { toNumber, formatCurrencyPrecise as formatCurrency } from "@/lib/format";

// Phase 1 of the native expense ledger (Ryan, 2026-10-04) -- plain
// manual entry, no bank feed yet. Deliberately separate from the
// existing Overhead Costs section on /materials, which keeps working
// unchanged; this is the new transaction-level half, reconciled into a
// single P&L view in a later phase.
type ExpensesPageProps = {
  searchParams: Promise<{ month?: string; status?: string }>;
};

function currentMonth(): string {
  return phoenixToday().slice(0, 7);
}

function monthBounds(month: string): { start: string; end: string } {
  const [year, m] = month.split("-").map(Number);
  const start = `${month}-01`;
  const nextMonth = new Date(year, m, 1);
  const end = nextMonth.toISOString().slice(0, 10);

  return { start, end };
}

function shiftMonth(month: string, by: number): string {
  const [year, m] = month.split("-").map(Number);
  return new Date(Date.UTC(year, m - 1 + by, 1)).toISOString().slice(0, 7);
}

export default async function ExpensesPage({ searchParams }: ExpensesPageProps) {
  const params = await searchParams;
  const month = params.month || currentMonth();
  const { start, end } = monthBounds(month);
  // Needs-review rows (mainly from the QuickBooks import -- Ryan, 2026-10-04:
  // "I am on expenses and don't see where I need to clean up") can fall in
  // any month, so this view deliberately ignores the month filter entirely
  // rather than making him click through nine months one at a time.
  const showingNeedsReview = params.status === "needs_review";

  // .is("ledger_type", null) excludes journal entries (migration 096,
  // owner draws/loan payments/transfers/contributions) -- those live on
  // /expenses/journal instead, same reasoning as the status filter
  // above but for a different kind of "not a real expense" row.
  const baseQuery = supabaseServer
    .from("expenses")
    .select(
      "id, vendor, description, category, ledger_type, amount, expense_date, notes, created_by_name, status, job_costing_treatment, amortization_end_date"
    )
    .is("ledger_type", null);

  const { data, error } = showingNeedsReview
    ? await baseQuery
        .eq("status", "needs_review")
        .order("expense_date", { ascending: false })
    : await baseQuery
        .gte("expense_date", start)
        .lt("expense_date", end)
        .order("expense_date", { ascending: false });

  const expenses = (data ?? []) as ExpenseRow[];

  const { count: needsReviewCount } = await supabaseServer
    .from("expenses")
    .select("id", { count: "exact", head: true })
    .eq("status", "needs_review")
    .is("ledger_type", null);

  // Recurring Charges Check (migration 089) is always scoped to `month`,
  // regardless of the Needs Review toggle above -- when that toggle is on,
  // `expenses` is the cross-month needs_review list, not this month's, so
  // this fetches its own month-scoped slice rather than reusing it.
  const recurringCharges = await fetchRecurringCharges();
  const monthExpensesForCheck = showingNeedsReview
    ? ((
        await supabaseServer
          .from("expenses")
          .select("vendor, description, category, amount, expense_date")
          .gte("expense_date", start)
          .lt("expense_date", end)
          .is("ledger_type", null)
      ).data ?? [])
    : expenses;
  const recurringChargeStatuses = checkRecurringCharges(
    recurringCharges,
    monthExpensesForCheck
  );
  const monthLabel = new Date(`${month}-01T00:00:00`).toLocaleDateString(
    "en-US",
    { month: "long", year: "numeric" }
  );

  const total = expenses.reduce((sum, expense) => sum + toNumber(expense.amount), 0);

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-[1800px]">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#9c7a20]">Financial</p>
            <h1 className="mt-1.5 text-3xl font-bold tracking-tight text-[#174734] sm:text-4xl">Expenses</h1>
          </div>

          <div className="flex flex-wrap gap-2">
            {(needsReviewCount ?? 0) > 0 && (
              <Link
                href="/expenses?status=needs_review"
                className="rounded-xl border border-[#9c7a20] bg-[#9c7a20] px-3 py-2 text-center text-xs font-bold text-white transition hover:bg-[#86680f]"
              >
                Needs Review ({needsReviewCount})
              </Link>
            )}
            <Link
              href="/reconciliation/deposits"
              className="rounded-xl border border-[#174734] px-3 py-2 text-center text-xs font-bold text-[#174734] transition hover:bg-[#174734]/5"
            >
              Match Deposits
            </Link>
            <Link
              href="/reconciliation/month-end"
              className="rounded-xl border border-[#174734] px-3 py-2 text-center text-xs font-bold text-[#174734] transition hover:bg-[#174734]/5"
            >
              Month-End Close
            </Link>
            <Link
              href="/expenses/totals"
              className="rounded-xl border border-[#174734] px-3 py-2 text-center text-xs font-bold text-[#174734] transition hover:bg-[#174734]/5"
            >
              Totals
            </Link>
            <Link
              href="/expenses/journal"
              className="rounded-xl border border-[#174734] px-3 py-2 text-center text-xs font-bold text-[#174734] transition hover:bg-[#174734]/5"
            >
              Journal
            </Link>
            <Link
              href="/expenses/job-costing"
              className="rounded-xl border border-[#174734] px-3 py-2 text-center text-xs font-bold text-[#174734] transition hover:bg-[#174734]/5"
            >
              Job Costing Pool
            </Link>
            <Link
              href="/materials"
              className="rounded-xl border border-[#174734] px-3 py-2 text-center text-xs font-bold text-[#174734] transition hover:bg-[#174734]/5"
            >
              Overhead Costs
            </Link>
          </div>
        </header>

        {error && (
          <section className="mt-4 rounded-2xl border border-red-200 bg-white p-5 shadow">
            <p className="font-bold text-red-700">
              Couldn&apos;t load expenses: {error.message}
            </p>
          </section>
        )}

        <Suspense fallback={<BankAccountsLoading />}>
          <BankAccounts />
        </Suspense>

        <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
          <Fold title="Add Expense">
            <AddExpenseForm />
          </Fold>
          <RecurringChargesSection statuses={recurringChargeStatuses} charges={recurringCharges} monthLabel={monthLabel} />
        </div>

        <section className="mt-4 rounded-2xl bg-white p-4 shadow sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold">
                {showingNeedsReview ? "Needs Review, Every Month" : monthLabel}
              </h2>
              <p className="text-sm text-[#6b705c]">
                <b className="text-[#174734]">{formatCurrency(total)}</b> · {expenses.length} {expenses.length === 1 ? "expense" : "expenses"}
              </p>
            </div>

            {showingNeedsReview ? (
              <Link
                href="/expenses"
                className="rounded-lg border border-[#d9d4c6] px-3 py-2 text-sm font-semibold text-[#174734] hover:bg-[#f7f6f1]"
              >
                Back to current month
              </Link>
            ) : (
              <MonthPicker month={month} previous={shiftMonth(month, -1)} next={shiftMonth(month, 1)} />
            )}
          </div>

          {expenses.length === 0 ? (
            <p className="rounded-xl bg-[#f7f6f1] px-3 py-4 text-sm text-[#6b705c]">
              {showingNeedsReview ? "Nothing left to review." : "No expenses logged for this month yet."}
            </p>
          ) : showingNeedsReview ? (
            <div className="grid items-start gap-2 lg:grid-cols-2">
              {expenses.map((expense) => (
                <ExpenseRowItem key={expense.id} expense={expense} />
              ))}
            </div>
          ) : (
            <ExpenseList key={month} expenses={expenses} />
          )}
        </section>
      </div>
    </main>
  );
}
