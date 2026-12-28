export const dynamic = "force-dynamic";
export const revalidate = 0;

// Stripe Payouts (Ryan, 2026-12-21): when card and bank payments will
// reach the bank. Live from Stripe (lib/stripePayouts.ts).
import { Badge, Card, EmptyState, PageShell, PageHeader, StatTile } from "@/app/components/ui";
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

const STATUS_LABEL: Record<string, string> = {
  pending: "Sending",
  in_transit: "On the way",
  paid: "Arrived",
  failed: "Failed",
  canceled: "Canceled",
};

export default async function PayoutsPage() {
  const view = await loadPayoutsView();

  return (
    <PageShell maxWidth="max-w-[1800px]">
      <PageHeader kicker="Financial" title="Stripe Payouts" />

      {!view.ok ? (
        <EmptyState icon="banknote" title="Couldn't reach Stripe" body={view.error} />
      ) : (
        <>
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <StatTile
              center
              label="On the way to the bank"
              value={money(view.onTheWay)}
              icon="landmark"
              tone="good"
              hint={view.nextArrival ? `Next: ${money(view.nextArrival.amount)} on ${longDay(view.nextArrival.arrivalDate)}` : "Nothing in transit"}
            />
            <StatTile
              center
              label="Still clearing at Stripe"
              value={money(view.stillClearing)}
              icon="clock"
              hint="Recent payments not yet released"
            />
            <StatTile
              center
              label="Ready to pay out"
              value={money(view.availableNow)}
              icon="circle-dollar-sign"
              hint={view.schedule}
            />
          </section>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card title="Coming to the bank" icon="calendar-clock">
              {view.upcoming.length === 0 && view.clearingByDay.length === 0 ? (
                <p className="text-sm text-[#6b705c]">Nothing on the way right now.</p>
              ) : (
                <ul className="divide-y divide-[#f0ece2]">
                  {view.upcoming.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                      <span>
                        <span className="font-semibold">{longDay(p.arrivalDate)}</span>
                        <span className="ml-2"><Badge tone="good">{STATUS_LABEL[p.status] ?? p.status}</Badge></span>
                      </span>
                      <span className="font-semibold tabular-nums">{money(p.amount)}</span>
                    </li>
                  ))}
                  {view.clearingByDay.map((row) => (
                    <li key={row.day} className="flex items-center justify-between gap-3 py-2 text-sm">
                      <span>
                        <span className="font-semibold">{longDay(row.day)}</span>
                        <span className="ml-2"><Badge tone="info">Released by Stripe</Badge></span>
                      </span>
                      <span className="tabular-nums text-[#3f4536]">{money(row.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-xs text-[#6b705c]">
                &quot;Released by Stripe&quot; is the day clearing money becomes a payout; it usually lands in the bank
                the same or next business day.
              </p>
            </Card>

            <Card title="Recent payouts" icon="banknote">
              {view.recent.length === 0 ? (
                <p className="text-sm text-[#6b705c]">No payouts yet.</p>
              ) : (
                <ul className="divide-y divide-[#f0ece2]">
                  {view.recent.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                      <span>
                        {longDay(p.arrivalDate)}
                        {p.status === "failed" && <span className="ml-2"><Badge tone="bad">Failed</Badge></span>}
                      </span>
                      <span className="font-semibold tabular-nums">{money(p.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}
    </PageShell>
  );
}
