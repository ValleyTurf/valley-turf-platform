// The Stripe Deposits line on Invoices & Payments: what's landing next, and
// opened, when card and bank payments reach the bank and whose are in each.
import { Chevron } from "@/app/components/Cards";
import { Badge } from "@/app/components/ui";
import { getLandedPayoutBreakdown, type PayoutBreakdownLine } from "@/lib/payoutMatches";
import { listLandedPayouts, loadPayoutsView } from "@/lib/stripePayouts";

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

// `open` is a deposit's id (from the In Bank column), or anything else to just
// open the section.
export default async function Deposits({ open }: { open: string | null }) {
  const view = await loadPayoutsView();
  if (!view.ok) {
    return (
      <p id="deposits" className="rounded-2xl border border-[#ece8dc] bg-white px-4 py-3 text-sm shadow-sm">
        <b>Stripe Deposits</b> <span className="text-[#6b705c]">Couldn&apos;t reach Stripe just now.</span>
      </p>
    );
  }

  const asked = open && !view.recent.some((p) => p.id === open) ? (await listLandedPayouts().catch(() => [])).find((p) => p.id === open) : undefined;
  const recent = asked ? [asked, ...view.recent] : view.recent;
  const inside = await Promise.all(recent.map((p) => getLandedPayoutBreakdown(p.id)));

  return (
    <details
      id="deposits"
      key={open ?? "closed"}
      open={Boolean(open)}
      className="group/all scroll-mt-20 overflow-hidden rounded-2xl border border-[#ece8dc] bg-white shadow-sm"
    >
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-2.5 gap-y-1 px-4 py-3 text-sm [&::-webkit-details-marker]:hidden">
        <b>Stripe Deposits</b>
        {view.nextArrival ? (
          <>
            <Badge tone="good">{money(view.onTheWay)} on the way</Badge>
            <span className="text-[#6b705c]">Lands {longDay(view.nextArrival.arrivalDate)}</span>
          </>
        ) : view.stillClearing > 0 ? (
          <Badge tone="info">{money(view.stillClearing)} still clearing</Badge>
        ) : (
          <span className="text-[#6b705c]">
            {view.recent[0] ? `Last one ${money(view.recent[0].amount)} on ${longDay(view.recent[0].arrivalDate)}` : "None yet"}
          </span>
        )}
        <span className="ml-auto">
          <Chevron className="group-open/all:rotate-180" />
        </span>
      </summary>

      <div className="grid grid-cols-3 border-t border-[#eee9dc] bg-[#f7f6f1] text-center">
        {[
          ["On the Way to the Bank", view.onTheWay, view.nextArrival ? `Lands ${longDay(view.nextArrival.arrivalDate)}` : "Nothing in transit"],
          ["Still Clearing at Stripe", view.stillClearing, "Recent payments not released yet"],
          ["Ready to Pay Out", view.availableNow, view.schedule],
        ].map(([label, amount, note]) => (
          <div key={label} className="px-2 py-2.5">
            <p className="text-xs font-bold text-[#9c7a20]">{label}</p>
            <p className="text-base font-bold tabular-nums sm:text-lg">{money(Number(amount))}</p>
            <p className="text-xs text-[#6b705c]">{note}</p>
          </div>
        ))}
      </div>
      <div className="grid border-t border-[#eee9dc] lg:grid-cols-2 lg:divide-x lg:divide-[#eee9dc]">
        <section>
          <h2 className="px-4 py-2.5 text-[15px] font-bold">Coming to the Bank</h2>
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

        <section className="border-t border-[#eee9dc] lg:border-t-0">
          <h2 className="px-4 py-2.5 text-[15px] font-bold">Recent Deposits</h2>
          {recent.length === 0 && <p className={`${ROW} text-sm text-[#6b705c]`}>No deposits yet.</p>}
          {recent.map((p, index) => (
            <details key={p.id} open={p.id === open} className="group">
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
    </details>
  );
}
