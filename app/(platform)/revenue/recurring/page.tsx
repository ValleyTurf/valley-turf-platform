export const dynamic = "force-dynamic";
export const revalidate = 0;

// Recurring Revenue, opened from Revenue. The math is in
// lib/recurringRevenue.ts.
import { OpenCard, Panel } from "@/app/components/Cards";
import Link from "@/app/components/Link";
import { formatCurrency, formatDateOnly } from "@/lib/format";
import { getRecurringRevenueSummary } from "@/lib/recurringRevenue";
import { howOftenPaid, type Mover } from "@/lib/recurringRevenueLogic";

function formatMonthLabel(monthKey: string): string {
  const [year, month] = monthKey.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric" }).format(new Date(Date.UTC(year, month - 1, 1)));
}

const exactPrice = (price: number) => `$${price.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(price) ? 0 : 2 })}`;
// Each month is shown by the year: only monthly plans charge monthly, so a
// monthly average was hard to follow (Ryan, 2027-01-01).
const signed = (amount: number) => `${amount > 0 ? "+" : amount < 0 ? "-" : ""}${formatCurrency(Math.abs(amount))}`;

const sinceMonth = (day: string) => formatMonthLabel(day.slice(0, 7));

function Movers({ title, movers }: { title: string; movers: (Mover & { reason?: string | null })[] }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-bold text-[#9c7a20]">{title}</p>
      {movers.length === 0 && <p className="mt-1 text-[#6b705c]">Nobody</p>}
      {movers.map((mover) => (
        <div key={mover.clientId} className="flex items-baseline justify-between gap-3 border-b border-[#eee9dc] py-1.5 last:border-0">
          <div className="min-w-0">
            <Link href={`/customers/${encodeURIComponent(mover.clientId)}`} className="font-bold hover:underline">
              {mover.name}
            </Link>
            <p className="text-xs text-[#6b705c]">
              {formatDateOnly(mover.on)}
              {mover.customerSince ? ` · Customer since ${sinceMonth(mover.customerSince)}` : ""}
              {mover.reason ? ` · ${mover.reason}` : ""}
            </p>
          </div>
          <span className="shrink-0 text-right font-bold">
            {mover.prices.map(({ price, frequency }, i) => (
              <span key={i} className="block">
                {exactPrice(price)} {howOftenPaid(frequency)}
              </span>
            ))}
          </span>
        </div>
      ))}
    </div>
  );
}

export default async function RecurringRevenuePage() {
  const summary = await getRecurringRevenueSummary(12);

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-[1800px]">
        <header className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#9c7a20]">Financial</p>
            <h1 className="mt-2 text-3xl font-bold sm:text-4xl">Recurring Revenue</h1>
          </div>

          <Link href="/revenue" className="rounded-xl border border-[#174734] px-5 py-3 text-center text-sm font-bold transition hover:bg-white">
            Back to Revenue
          </Link>
        </header>

        <section className="mt-5 grid gap-3 sm:grid-cols-3">
          {[
            ["A Year", formatCurrency(summary.currentMrr * 12)],
            ["Average Month", formatCurrency(summary.currentMrr)],
            ["Active Plans", String(summary.activeRecurringJobs)],
          ].map(([label, value]) => (
            <div key={label} className="rounded-2xl bg-white p-4 text-center shadow">
              <p className="text-xs font-bold uppercase tracking-wide text-[#9c7a20]">{label}</p>
              <p className="mt-1 text-2xl font-bold">{value}</p>
            </div>
          ))}
        </section>

        <div className="mt-4">
          <Panel title="Joined and Left">
            {summary.months.map((row) => (
              <OpenCard
                key={row.month}
                title={formatMonthLabel(row.month)}
                sub={`${row.joined.length} joined, ${row.left.length} left`}
                value={
                  <span className={row.netMrr < 0 ? "text-red-700" : row.netMrr > 0 ? "text-[#226246]" : ""}>{signed(row.netMrr * 12)} a year</span>
                }
              >
                <div className="grid gap-x-8 gap-y-4 py-2 lg:grid-cols-2">
                  <Movers title="Joined" movers={row.joined} />
                  <Movers title="Left" movers={row.left} />
                </div>
              </OpenCard>
            ))}
          </Panel>
        </div>
      </div>
    </main>
  );
}
