export const dynamic = "force-dynamic";
export const revalidate = 0;

// The Stripe Deposits tab of Invoices & Payments (Ryan, 2026-12-21): when card and bank payments will
// reach the bank. Live from Stripe (lib/stripePayouts.ts).
import { Chevron } from "@/app/components/Cards";
import { Badge, EmptyState } from "@/app/components/ui";
import MoneyTabs from "../../invoices/MoneyTabs";
import { getLandedPayoutBreakdown, type PayoutBreakdownLine } from "@/lib/payoutMatches";
import { loadPayoutsView } from "@/lib/stripePayouts";

function money(value: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value);
}

function longDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

const BOX = "rounded-2xl border border-[#ece8dc] bg-white shadow-sm";
const ROW = "border-t border-[#eee9dc] px-4 py-2.5";

// "2 payments, 1 refund"
function whatsInside(lines: PayoutBreakdownLine[]): string {
  return [
    ["Payment", "payment"],
    ["Refund", "refund"],
  ]
    .map(([kind, word]) => [lines.filter((line) => line.kind === kind).length, word] as const)
    .filter(([count]) => count > 0)
    .map(([count, word]) => `${count} ${word}${count === 1 ? "" : "s"}`)
    .join(", ");
}

const STATUS_LABEL: Record<string, string> = {
  pending: "Sending",
  in_transit: "On the way",
  paid: "Arrived",
  failed: "Failed",
  canceled: "Canceled",
};

export default async function PayoutsPage() {
  const view = await loadPayoutsView();
  const inside = view.ok ? await Promise.all(view.recent.map((p) => getLandedPayoutBreakdown(p.id))) : [];

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-[1800px] space-y-3.5">
        <MoneyTabs on="deposits" />

        {!view.ok ? (
          <EmptyState icon="banknote" title="Couldn't reach Stripe" body={view.error} />
        ) : (
          <>
            <section className="grid grid-cols-3 gap-2 sm:gap-3">
              {[
                ["On the Way to the Bank", view.onTheWay, view.nextArrival ? `Lands ${longDay(view.nextArrival.arrivalDate)}` : "Nothing in transit"],
                ["Still Clearing at Stripe", view.stillClearing, "Recent payments not released yet"],
                ["Ready to Pay Out", view.availableNow, view.schedule],
              ].map(([label, amount, note]) => (
                <div key={label} className={`${BOX} px-2 py-3 text-center`}>
                  <p className="text-xs font-bold text-[#9c7a20]">{label}</p>
                  <p className="my-0.5 text-base font-bold tabular-nums sm:text-xl">{money(Number(amount))}</p>
                  <p className="text-xs text-[#6b705c]">{note}</p>
                </div>
              ))}
            </section>

            <div className="grid items-start gap-3.5 lg:grid-cols-2">
              <section className={BOX}>
                <h2 className="px-4 py-3.5 text-[17px] font-bold">Coming to the Bank</h2>
                {view.upcoming.length === 0 && view.clearingByDay.length === 0 && (
                  <p className={`${ROW} text-sm text-[#6b705c]`}>Nothing on the way right now.</p>
                )}
                {[
                  ...view.upcoming.map((p) => ({
                    key: p.id,
                    day: p.arrivalDate,
                    amount: p.amount,
                    label: STATUS_LABEL[p.status] ?? p.status,
                    tone: "good" as const,
                  })),
                  ...view.clearingByDay.map((row) => ({
                    key: row.day,
                    day: row.day,
                    amount: row.amount,
                    label: "Released by Stripe",
                    tone: "info" as const,
                  })),
                ].map((row) => (
                  <div key={row.key} className={`${ROW} flex items-center gap-2.5 text-sm`}>
                    <b>{longDay(row.day)}</b>
                    <Badge tone={row.tone}>{row.label}</Badge>
                    <b className="ml-auto tabular-nums">{money(row.amount)}</b>
                  </div>
                ))}
              </section>

              <section className={`${BOX} overflow-hidden`}>
                <h2 className="px-4 py-3.5 text-[17px] font-bold">Recent Deposits</h2>
                {view.recent.length === 0 && <p className={`${ROW} text-sm text-[#6b705c]`}>No deposits yet.</p>}
                {view.recent.map((p, index) => (
                  <details key={p.id} className="group">
                    <summary
                      className={`${ROW} grid cursor-pointer list-none grid-cols-[1fr_1.4fr_auto_20px] items-center gap-2.5 text-sm [&::-webkit-details-marker]:hidden`}
                    >
                      <b>{longDay(p.arrivalDate)}</b>
                      <span className="text-[13px] text-[#6b705c]">
                        {p.status === "failed" ? <span className="font-bold text-red-700">Failed</span> : whatsInside(inside[index].lines)}
                      </span>
                      <b className="text-right tabular-nums">{money(p.amount)}</b>
                      <Chevron className="group-open:rotate-180" />
                    </summary>
                    <div className="bg-[#f7f6f1] py-1.5 pl-7 pr-4 text-[13px]">
                      {inside[index].lines.map((line, n) => (
                        <p key={n} className="flex items-baseline justify-between gap-3 py-1">
                          <span className="min-w-0">{line.kind === "Payment" && line.customer ? line.customer : line.label}</span>
                          <span className="shrink-0 tabular-nums">
                            {line.fee !== 0 && (
                              <span className="mr-2.5 text-[#6b705c]">
                                {money(line.amount)} - {money(line.fee)} fee
                              </span>
                            )}
                            <b>{money(line.amount - line.fee)}</b>
                          </span>
                        </p>
                      ))}
                      {inside[index].error && <p className="py-1 text-[#6b705c]">{inside[index].error}</p>}
                    </div>
                  </details>
                ))}
              </section>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
