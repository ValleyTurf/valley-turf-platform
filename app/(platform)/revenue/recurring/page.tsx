export const dynamic = "force-dynamic";
export const revalidate = 0;

// Recurring-revenue (MRR) dashboard -- ROADMAP.md Fresh Ideas #4. All the
// actual math lives in lib/recurringRevenue.ts; this page is display only.
import { OpenCard, Panel } from "@/app/components/Cards";
import Link from "@/app/components/Link";
import { formatCurrency, formatDateOnly } from "@/lib/format";
import { getRecurringRevenueSummary } from "@/lib/recurringRevenue";
import type { Mover } from "@/lib/recurringRevenueLogic";

function formatMonthLabel(monthKey: string): string {
  const [year, month] = monthKey.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric" }).format(
    new Date(Date.UTC(year, month - 1, 1))
  );
}

const signed = (amount: number) => `${amount > 0 ? "+" : amount < 0 ? "-" : ""}${formatCurrency(Math.abs(amount))}`;

function Movers({ title, movers }: { title: string; movers: Mover[] }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-bold text-[#9c7a20]">{title}</p>
      {movers.length === 0 && <p className="mt-1 text-[#6b705c]">Nobody</p>}
      {movers.map((mover) => (
        <div key={mover.jobId} className="flex items-baseline justify-between gap-3 border-b border-[#eee9dc] py-1.5 last:border-0">
          <div className="min-w-0">
            {mover.clientId ? (
              <Link href={`/customers/${encodeURIComponent(mover.clientId)}`} className="font-bold hover:underline">
                {mover.name}
              </Link>
            ) : (
              <span className="font-bold">{mover.name}</span>
            )}
            <p className="text-xs text-[#6b705c]">
              {formatDateOnly(mover.on)}
              {mover.note ? ` · ${mover.note}` : ""}
            </p>
          </div>
          <span className="shrink-0 font-bold">{formatCurrency(mover.value)}/mo</span>
        </div>
      ))}
    </div>
  );
}

export default async function RecurringRevenuePage() {
  const summary = await getRecurringRevenueSummary(12);

  // Leaving wasn't tracked before September 2026, so skip quiet months then.
  const shown = summary.months.filter((row) => row.lostTracked || row.joined.length > 0);

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-[1800px]">
        <header className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#9c7a20]">
              Financial
            </p>
            <h1 className="mt-2 text-3xl font-bold sm:text-4xl">
              Recurring Revenue
            </h1>
          </div>

          <Link
            href="/revenue"
            className="rounded-xl border border-[#174734] px-5 py-3 text-center text-sm font-bold transition hover:bg-white"
          >
            Back to Financial Dashboard
          </Link>
        </header>

        <section className="mt-5 rounded-2xl bg-white p-4 text-center shadow">
          <p className="text-sm font-semibold uppercase tracking-[0.1em] text-[#9c7a20]">
            Recurring Revenue a Month
          </p>
          <p className="mt-2 text-4xl font-bold">
            {formatCurrency(summary.currentMrr)}
          </p>
          <p className="mt-1 text-sm text-[#6b705c]">
            Across {summary.activeRecurringJobs} active recurring plan
            {summary.activeRecurringJobs === 1 ? "" : "s"}.
          </p>
        </section>

        <div className="mt-4">
          <Panel title="Joined and Left">
            {shown.map((row) => (
              <OpenCard
                key={row.month}
                title={formatMonthLabel(row.month)}
                sub={
                  row.lostTracked
                    ? `${row.joined.length} joined, ${row.left.length} left`
                    : `${row.joined.length} joined`
                }
                value={
                  <span className={row.netMrr < 0 ? "text-red-700" : row.netMrr > 0 ? "text-[#226246]" : ""}>{signed(row.netMrr)}</span>
                }
                note={`${signed(row.newMrr)} new${row.lostTracked ? `, ${signed(-row.lostMrr)} lost` : ""}`}
              >
                <div className="grid gap-x-8 gap-y-4 py-2 lg:grid-cols-2">
                  <Movers title="Joined" movers={row.joined} />
                  {row.lostTracked && <Movers title="Left" movers={row.left} />}
                </div>
              </OpenCard>
            ))}
          </Panel>
        </div>
      </div>
    </main>
  );
}
