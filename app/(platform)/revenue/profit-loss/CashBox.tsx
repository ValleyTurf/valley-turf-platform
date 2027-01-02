// Cash, next 9 weeks. Used to be its own page, Cash Flow Forecast. Math in
// lib/cashFlowForecastLogic.ts, numbers from lib/cashFlowForecast.ts.
import { Chevron, Tile } from "@/app/components/Cards";
import { loadCashFlowForecast } from "@/lib/cashFlowForecast";
import { addDays, REGULAR_LOAN_PAYMENT } from "@/lib/cashFlowForecastLogic";
import { formatCurrency } from "@/lib/format";
import { phoenixDayOf } from "@/lib/phoenixDate";
import { shortDay } from "@/lib/shortDay";

const CELL = "px-1.5 py-2 text-right sm:px-2.5";
const WIDE = "hidden sm:table-cell";
const money = (value: number | null) => (value === null ? "-" : formatCurrency(value));
const color = (value: number | null) => (value === null ? "" : value < 0 ? "text-red-700" : value < 3000 ? "text-[#9c7a20]" : "");

export default async function CashBox() {
  const data = await loadCashFlowForecast().catch((error) => {
    console.error("Cash forecast failed:", error);
    return null;
  });

  return (
    <section id="cash" className="mt-4 scroll-mt-20 rounded-2xl bg-white p-4 shadow sm:p-5">
      <h2 className="text-lg font-bold">Cash, Next 9 Weeks</h2>
      {data ? <Weeks data={data} /> : <p className="mt-3 text-sm text-red-700">Couldn&apos;t load this right now. Reload the page to try again.</p>}
    </section>
  );
}

function Weeks({ data }: { data: Awaited<ReturnType<typeof loadCashFlowForecast>> }) {
  const { weeks, lowWeek, atRiskInvoices, atRiskAmount } = data.forecast;
  const cash = data.startingCash;
  const last = weeks[weeks.length - 1];
  const sum = (pick: (week: (typeof weeks)[number]) => number) => weeks.reduce((total, week) => total + pick(week), 0);
  const comingIn = (week: (typeof weeks)[number]) => week.invoicesIn + week.recurringIn + week.oneOffIn;
  const costs = sum((week) => week.costsOut);
  const loan = sum((week) => week.loanOut);
  const inAll = sum(comingIn);
  const aMonth = (total: number) => formatCurrency(Math.round(((total / weeks.length) * 52) / 12 / 100) * 100);
  const low = lowWeek?.expectedEnd ?? null;

  return (
    <>
      {cash === null && (
        <p className="mt-3 rounded-xl border border-[#d4af37] bg-[#fffaf0] p-3 text-sm">
          There&apos;s no bank balance yet. Connect an account in Settings, Bank Feed to see cash.
        </p>
      )}
      <div className="mt-3 grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <Tile
          label="Cash Today"
          value={money(cash)}
          note={`${data.cashAccountCount} ${data.cashAccountCount === 1 ? "account" : "accounts"}${data.balanceAsOf ? `, as of ${shortDay(phoenixDayOf(data.balanceAsOf), data.today)}` : ""}`}
        />
        <Tile label="Coming In" value={formatCurrency(inAll)} note={`About ${aMonth(inAll)} a month`} />
        <Tile label="Going Out" value={formatCurrency(costs + loan)} note={`${formatCurrency(costs)} business, ${formatCurrency(loan)} loan`} />
        <Tile
          label={`Cash by ${shortDay(addDays(last.startDate, 6), data.today)}`}
          value={money(last.expectedEnd)}
          note={
            low === null || cash === null || !lowWeek
              ? ""
              : low >= cash
                ? "Never below today"
                : `Lowest ${formatCurrency(low)}, week of ${shortDay(lowWeek.startDate, data.today)}`
          }
        />
      </div>

      <table className="mt-3 w-full text-[13px] tabular-nums sm:text-sm">
        <thead>
          <tr className="bg-[#f7f6f1] text-[10px] font-bold uppercase tracking-[0.06em] text-[#6b705c] sm:text-[11px]">
            <th className={`${CELL} !text-left`}>Week Of</th>
            <th className={CELL}>Coming In</th>
            <th className={CELL}>Business Costs</th>
            <th className={CELL}>Loan Payments</th>
            <th className={CELL}>Cash</th>
            <th className={`${CELL} ${WIDE}`}>Cash, No One-Off Jobs</th>
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week.index} className="border-t border-[#eee9dc]">
              <td className={`${CELL} whitespace-nowrap !text-left font-bold`}>{shortDay(week.startDate, data.today)}</td>
              <td className={CELL}>{formatCurrency(comingIn(week))}</td>
              <td className={CELL}>{formatCurrency(week.costsOut)}</td>
              <td className={CELL}>{formatCurrency(week.loanOut)}</td>
              <td className={`${CELL} font-bold ${color(week.expectedEnd)}`}>{money(week.expectedEnd)}</td>
              <td className={`${CELL} ${WIDE} ${color(week.conservativeEnd) || "text-[#6b705c]"}`}>{money(week.conservativeEnd)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <details className="group mt-2 border-t border-[#eee9dc] pt-2">
        <summary className="flex cursor-pointer list-none items-center justify-between text-[13px] font-semibold text-[#6b705c] [&::-webkit-details-marker]:hidden">
          How this is figured
          <Chevron className="group-open:rotate-180" />
        </summary>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[13px] text-[#4b5043]">
          <li>
            <b>Coming in:</b> {data.openInvoiceCount} unpaid {data.openInvoiceCount === 1 ? "invoice" : "invoices"} (
            {formatCurrency(data.openInvoiceTotal)}), with less expected from late ones, every recurring visit on your schedule at its price, and
            one-off jobs at what you did in the same month last year ({formatCurrency(sum((week) => week.oneOffIn))}). Money lands about 5 days after
            the work.
            {atRiskInvoices > 0 && ` Left out: ${atRiskInvoices} more than 60 days late, ${formatCurrency(atRiskAmount)}.`}
          </li>
          <li>
            <b>Business costs:</b> your average over the last 13 weeks ({formatCurrency(data.weeklyCosts)} a week), payroll and card fees included and
            refunds taken off. What you buy on the card counts when you buy it, not again when you pay the card. A big bill in one week will hit
            harder than this shows.
          </li>
          <li>
            <b>Loan payments:</b> the regular {formatCurrency(REGULAR_LOAN_PAYMENT)} a month, interest included, spread over the weeks. Anything extra
            you pay isn&apos;t in here.
          </li>
          <li>
            <b>Cash:</b> your checking and savings balances from the bank. Gold means under $3,000 and red means below zero.
          </li>
        </ul>
      </details>
    </>
  );
}
