export const dynamic = "force-dynamic";
export const revalidate = 0;
// Writing a memo gathers a month of numbers and waits on the AI.
export const maxDuration = 120;

// AI CFO monthly memo (Ryan, 2026-12-20, top-10 list 14 #4). Written
// automatically on the 1st for the month that just ended and emailed to
// the daily-email recipients; any month can be written or rewritten
// here. See lib/cfoMemo.ts.
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/currentUser";
import { getCfoMemo, listCfoMemoMonths } from "@/lib/cfoMemo";
import { monthLabel, previousMonth } from "@/lib/cfoMemoLogic";
import { toPhoenixDateString } from "@/lib/phoenixDate";
import { formatCurrency } from "@/lib/format";
import { emailMemoAction, writeMemoAction } from "./actions";
import SubmitButton from "./SubmitButton";

type PageProps = {
  searchParams: Promise<{ month?: string; error?: string; emailed?: string }>;
};

function recentMonths(current: string, count: number): string[] {
  const months: string[] = [];
  let m = current;
  for (let i = 0; i < count; i++) {
    months.push(m);
    m = previousMonth(m);
  }
  return months;
}

function money(value: number | null | undefined): string {
  return value == null ? "-" : formatCurrency(value);
}

export default async function CfoMemoPage({ searchParams }: PageProps) {
  const user = await getCurrentUser();
  if (!user || user.role === "staff") redirect("/revenue");

  const params = await searchParams;
  const today = toPhoenixDateString(new Date().toISOString()) ?? new Date().toISOString().slice(0, 10);
  const thisMonth = today.slice(0, 7);
  const lastMonth = previousMonth(thisMonth);
  const month = /^\d{4}-\d{2}$/.test(params.month ?? "") ? (params.month as string) : lastMonth;

  const [memo, savedMonths] = await Promise.all([getCfoMemo(month), listCfoMemoMonths()]);
  const saved = new Set(savedMonths);
  const facts = memo?.facts;

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.3em] text-[#9c7a20]">Valley Turf Revival OS</p>
            <h1 className="mt-2 text-3xl font-bold sm:text-4xl">CFO Memo</h1>
            <p className="mt-2 max-w-2xl text-[#6b705c]">
              A plain-English read on each month: what changed in profit and why, where cash stands, and three
              things to do. Written by AI from your own P&amp;L, job costing, recurring revenue and bank numbers.
              It writes itself on the 1st and lands in your email.
            </p>
          </div>
          <Link
            href="/reports"
            className="rounded-xl border border-[#174734] px-5 py-3 text-center text-sm font-bold transition hover:bg-white"
          >
            Back to Reports
          </Link>
        </header>

        <form method="get" className="flex flex-wrap items-center gap-2">
          <label className="text-sm font-bold" htmlFor="month">
            Month
          </label>
          <select
            id="month"
            name="month"
            defaultValue={month}
            className="rounded-xl border border-[#d9d4c6] bg-white px-3 py-2 text-sm"
          >
            {recentMonths(thisMonth, 13).map((m) => (
              <option key={m} value={m}>
                {monthLabel(m)}
                {m === thisMonth ? " (so far)" : ""}
                {saved.has(m) ? " - memo saved" : ""}
              </option>
            ))}
          </select>
          <button type="submit" className="rounded-xl border border-[#174734] px-4 py-2 text-sm font-bold hover:bg-white">
            Show
          </button>
        </form>

        {params.error && (
          <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{params.error}</p>
        )}
        {params.emailed && (
          <p className="rounded-xl bg-[#eef4ee] px-4 py-3 text-sm font-semibold">
            Emailed to {params.emailed} recipient{params.emailed === "1" ? "" : "s"}.
          </p>
        )}

        <section className="rounded-2xl bg-white p-5 shadow sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold">{monthLabel(month)}</h2>
            <div className="flex flex-wrap gap-2">
              <form action={writeMemoAction}>
                <input type="hidden" name="month" value={month} />
                <SubmitButton label={memo ? "Rewrite memo" : "Write memo"} pendingLabel="Writing... (up to a minute)" />
              </form>
              {memo && (
                <form action={emailMemoAction}>
                  <input type="hidden" name="month" value={month} />
                  <SubmitButton label="Email it" pendingLabel="Sending..." variant="outline" />
                </form>
              )}
            </div>
          </div>

          {month === thisMonth && (
            <p className="mt-2 text-xs text-[#9c7a20]">This month isn&apos;t over yet, so the numbers are partial.</p>
          )}

          {memo ? (
            <>
              <div className="mt-4 whitespace-pre-wrap text-[15px] leading-7">{memo.memo}</div>
              <p className="mt-4 text-xs text-[#6b705c]">
                Written {new Date(memo.createdAt).toLocaleString("en-US", { timeZone: "America/Phoenix" })}
                {memo.createdByName ? ` by ${memo.createdByName}` : ""}
                {memo.emailedAt ? "; emailed" : ""}. Written by AI; check anything before acting on it.
              </p>
            </>
          ) : (
            <p className="mt-4 text-sm text-[#6b705c]">No memo for this month yet. Tap Write memo.</p>
          )}
        </section>

        {facts && (
          <section className="rounded-2xl bg-white p-5 shadow sm:p-6">
            <h2 className="text-lg font-bold">The numbers it was written from</h2>
            <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-sm">
              <dt>Revenue</dt>
              <dd className="text-right font-bold">{money(facts.profitAndLoss?.revenue)}</dd>
              <dt>Net profit</dt>
              <dd className="text-right font-bold">
                {money(facts.profitAndLoss?.netProfit)}
                {facts.profitAndLoss?.netMarginPct != null ? ` (${facts.profitAndLoss.netMarginPct}%)` : ""}
              </dd>
              <dt>Net profit, {facts.comparedTo}</dt>
              <dd className="text-right">{money(facts.profitAndLossLastMonth?.netProfit)}</dd>
              <dt>Visits completed</dt>
              <dd className="text-right">{facts.visits.completed ?? "-"}</dd>
              <dt>Revenue per visit</dt>
              <dd className="text-right">{money(facts.visits.revenuePerVisit)}</dd>
              <dt>Job costing margin</dt>
              <dd className="text-right">{facts.jobCosting ? `${facts.jobCosting.marginPct}%` : "-"}</dd>
              <dt>Invoices missing job costs</dt>
              <dd className="text-right">{facts.jobCosting?.invoicesMissingJobCosts ?? "-"}</dd>
              <dt>Monthly recurring revenue</dt>
              <dd className="text-right">{money(facts.recurringCustomers?.monthlyRecurringRevenueNow)}</dd>
              <dt>Cash in the bank</dt>
              <dd className="text-right">{money(facts.cash?.cashInBank)}</dd>
              <dt>Owed by customers</dt>
              <dd className="text-right">{money(facts.cash?.owedByCustomers)}</dd>
              <dt>Failed autopay charges</dt>
              <dd className="text-right">{facts.autopay?.failedCharges ?? "-"}</dd>
            </dl>
            <details className="mt-4">
              <summary className="cursor-pointer text-xs font-bold text-[#9c7a20]">Everything the AI was given</summary>
              <pre className="mt-2 max-h-96 overflow-auto rounded-xl bg-[#f7f6f1] p-3 text-[11px]">
                {JSON.stringify(facts, null, 2)}
              </pre>
            </details>
          </section>
        )}
      </div>
    </main>
  );
}
