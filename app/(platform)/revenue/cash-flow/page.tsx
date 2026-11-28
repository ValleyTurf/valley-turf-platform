export const dynamic = "force-dynamic";
export const revalidate = 0;

// 9-week cash flow forecast. The math is in lib/cashFlowForecastLogic.ts
// and the data gathering in lib/cashFlowForecast.ts; this page only
// displays it, with the assumptions spelled out so the numbers can be
// trusted (or argued with) rather than taken on faith.
import Link from "next/link";
import { formatCurrency } from "@/lib/format";
import { loadCashFlowForecast } from "@/lib/cashFlowForecast";

function formatWeek(startDate: string): string {
  const [y, m, d] = startDate.split("-").map(Number);

  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, d))
  );
}

function cashClass(value: number | null): string {
  if (value === null) return "text-[#6b705c]";
  if (value < 0) return "font-bold text-red-700";
  if (value < 3000) return "font-bold text-[#9c7a20]";
  return "";
}

export default async function CashFlowPage() {
  const data = await loadCashFlowForecast();
  const { forecast } = data;
  const last = forecast.weeks[forecast.weeks.length - 1];

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.3em] text-[#9c7a20]">
              Valley Turf Revival OS
            </p>
            <h1 className="mt-2 text-3xl font-bold sm:text-4xl">Cash Flow Forecast</h1>
            <p className="mt-2 max-w-2xl text-[#6b705c]">
              Where your bank balance is headed over the next 9 weeks. It is an
              estimate built from today&apos;s balance, unpaid invoices, your
              revenue projection and your usual spending.
            </p>
          </div>
          <Link
            href="/revenue"
            className="rounded-xl border border-[#174734] px-5 py-3 text-center text-sm font-bold transition hover:bg-white"
          >
            Back to Financials
          </Link>
        </header>

        {data.startingCash === null && (
          <div className="rounded-2xl border border-[#d4af37] bg-[#fffaf0] p-4 text-sm">
            No bank balance is available yet, so running cash can&apos;t be shown. Connect a bank account
            in Settings &gt; Bank Feed and run a sync. Money in and out is still shown below.
          </div>
        )}

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl bg-white p-5 shadow">
            <p className="text-xs font-bold uppercase text-[#9c7a20]">Cash today</p>
            <p className="mt-2 text-2xl font-bold">
              {data.startingCash === null ? "Not available" : formatCurrency(data.startingCash)}
            </p>
            <p className="mt-1 text-xs text-[#6b705c]">
              {data.cashAccountCount} account{data.cashAccountCount === 1 ? "" : "s"}
              {data.balanceAsOf ? `, as of ${new Date(data.balanceAsOf).toLocaleDateString("en-US", { timeZone: "America/Phoenix" })}` : ""}
            </p>
          </div>

          <div className="rounded-2xl bg-white p-5 shadow">
            <p className="text-xs font-bold uppercase text-[#9c7a20]">Lowest point</p>
            <p className={`mt-2 text-2xl font-bold ${cashClass(forecast.lowWeek?.conservativeEnd ?? null)}`}>
              {forecast.lowWeek?.conservativeEnd == null ? "Not available" : formatCurrency(forecast.lowWeek.conservativeEnd)}
            </p>
            <p className="mt-1 text-xs text-[#6b705c]">
              {forecast.lowWeek ? `Week of ${formatWeek(forecast.lowWeek.startDate)} (cautious view)` : ""}
            </p>
          </div>

          <div className="rounded-2xl bg-white p-5 shadow">
            <p className="text-xs font-bold uppercase text-[#9c7a20]">In 9 weeks (cautious)</p>
            <p className={`mt-2 text-2xl font-bold ${cashClass(last.conservativeEnd)}`}>
              {last.conservativeEnd === null ? "Not available" : formatCurrency(last.conservativeEnd)}
            </p>
            <p className="mt-1 text-xs text-[#6b705c]">Unpaid invoices + recurring customers only</p>
          </div>

          <div className="rounded-2xl bg-white p-5 shadow">
            <p className="text-xs font-bold uppercase text-[#9c7a20]">In 9 weeks (expected)</p>
            <p className={`mt-2 text-2xl font-bold ${cashClass(last.expectedEnd)}`}>
              {last.expectedEnd === null ? "Not available" : formatCurrency(last.expectedEnd)}
            </p>
            <p className="mt-1 text-xs text-[#6b705c]">Also counts one-off and seasonal jobs</p>
          </div>
        </section>

        <section className="overflow-x-auto rounded-3xl bg-white p-5 shadow sm:p-8">
          <h2 className="text-lg font-bold">Week by week</h2>
          <table className="mt-4 w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#e7e2d5] text-xs uppercase text-[#9c7a20]">
                <th className="py-2 pr-3">Week of</th>
                <th className="py-2 pr-3 text-right">Unpaid invoices in</th>
                <th className="py-2 pr-3 text-right">Recurring in</th>
                <th className="py-2 pr-3 text-right">Spending out</th>
                <th className="py-2 pr-3 text-right">Cash (cautious)</th>
                <th className="py-2 text-right">Cash (expected)</th>
              </tr>
            </thead>
            <tbody>
              {forecast.weeks.map((week) => (
                <tr key={week.index} className="border-b border-[#f0ead9]">
                  <td className="py-2 pr-3 font-semibold">{formatWeek(week.startDate)}</td>
                  <td className="py-2 pr-3 text-right">{formatCurrency(week.invoicesIn)}</td>
                  <td className="py-2 pr-3 text-right">{formatCurrency(week.recurringIn)}</td>
                  <td className="py-2 pr-3 text-right">{formatCurrency(week.outflow)}</td>
                  <td className={`py-2 pr-3 text-right ${cashClass(week.conservativeEnd)}`}>
                    {week.conservativeEnd === null ? "-" : formatCurrency(week.conservativeEnd)}
                  </td>
                  <td className={`py-2 text-right ${cashClass(week.expectedEnd)}`}>
                    {week.expectedEnd === null ? "-" : formatCurrency(week.expectedEnd)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-[#6b705c]">
            Amber means under $3,000 and red means below zero. The expected view adds the one-off and
            seasonal estimate ({formatCurrency(forecast.weeks.reduce((s, w) => s + w.oneOffIn, 0))} over the period).
          </p>
        </section>

        <section className="rounded-3xl bg-white p-5 shadow sm:p-8">
          <h2 className="text-lg font-bold">What this assumes</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-[#4b5043]">
            <li>
              Unpaid invoices ({data.openInvoiceCount} totaling {formatCurrency(data.openInvoiceTotal)}) are
              expected a couple of days after their due date. Ones 1 to 30 days late count at 80%, 31 to 60
              days late at 50%, and anything more than 60 days late is left out.
              {forecast.atRiskInvoices > 0
                ? ` Left out right now: ${forecast.atRiskInvoices} invoice${forecast.atRiskInvoices === 1 ? "" : "s"} worth ${formatCurrency(forecast.atRiskAmount)}.`
                : ""}
            </li>
            <li>
              {data.hasProjection
                ? "Work not yet billed comes from your monthly revenue projection, spread across each month and collected about 12 days after it is done."
                : "No monthly revenue projection was found, so only unpaid invoices count as money in."}
            </li>
            <li>
              Spending out is your average over the last 13 weeks ({formatCurrency(data.weeklyOutflow)} a week),
              including payroll, fees and bills. Lumpy bills (insurance, taxes) are averaged out, so a big
              one in a single week will hit harder than shown.
            </li>
            <li>
              Cash today is the latest bank balance from your connected accounts. It does not include credit
              card balances or loans.
            </li>
          </ul>
        </section>
      </div>
    </main>
  );
}
