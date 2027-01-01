// When Stripe money reaches the bank (Ryan, 2026-12-21): payouts on the
// way, funds still clearing and the day each becomes available, money
// ready to pay out, and recent payouts. Read live from Stripe.
import "server-only";
import { unstable_cache } from "next/cache";
import { getStripeClient } from "@/lib/stripe";
import { describeSchedule, groupClearingByDay } from "@/lib/stripePayoutsLogic";

export type PayoutRow = {
  id: string;
  amount: number;
  arrivalDate: string; // YYYY-MM-DD
  status: string;
  method: string;
};

export type PayoutsView = {
  ok: true;
  availableNow: number;
  stillClearing: number;
  onTheWay: number;
  nextArrival: PayoutRow | null;
  upcoming: PayoutRow[];
  recent: PayoutRow[];
  clearingByDay: { day: string; amount: number }[];
  schedule: string;
};

// Stripe gives the day money lands as midnight UTC, so it's read in UTC.
// Reading it in Phoenix time made every deposit look a day early.
function landingDay(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toISOString().slice(0, 10);
}

function usd(list: { currency: string; amount: number }[] | undefined): number {
  return (list ?? []).filter((b) => b.currency === "usd").reduce((t, b) => t + b.amount, 0) / 100;
}

// Shown on the Dashboard and all of Invoices & Payments, so Stripe is asked
// at most once every ten minutes. Errors are thrown past the cache so a bad
// moment isn't remembered.
export async function loadPayoutsView(): Promise<PayoutsView | { ok: false; error: string }> {
  try {
    return await readPayouts();
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

const readPayouts = unstable_cache(
  async (): Promise<PayoutsView> => {
    const stripe = getStripeClient();
    const since = Math.floor(Date.now() / 1000) - 21 * 24 * 3600;

    const [balance, payouts, txns, account] = await Promise.all([
      stripe.balance.retrieve(),
      stripe.payouts.list({ limit: 30 }),
      stripe.balanceTransactions.list({ limit: 100, created: { gte: since } }),
      stripe.accounts.retrieveCurrent().catch(() => null),
    ]);

    const rows: PayoutRow[] = payouts.data.map((p) => ({
      id: p.id,
      amount: p.amount / 100,
      arrivalDate: landingDay(p.arrival_date),
      status: p.status,
      method: p.method,
    }));
    const upcoming = rows
      .filter((p) => p.status === "pending" || p.status === "in_transit")
      .sort((a, b) => a.arrivalDate.localeCompare(b.arrivalDate));
    const recent = rows.filter((p) => p.status === "paid" || p.status === "failed").slice(0, 10);

    const schedule = account?.settings?.payouts?.schedule;

    return {
      ok: true,
      availableNow: usd(balance.available),
      stillClearing: usd(balance.pending),
      onTheWay: upcoming.reduce((t, p) => t + p.amount, 0),
      nextArrival: upcoming[0] ?? null,
      upcoming,
      recent,
      clearingByDay: groupClearingByDay(
        txns.data.map((t) => ({ amountCents: t.net, availableOn: t.available_on, status: t.status })),
        landingDay,
      ),
      schedule: describeSchedule(schedule?.interval, schedule?.delay_days, schedule?.weekly_anchor ?? null, schedule?.monthly_anchor ?? null),
    };
  },
  ["stripe-payouts"],
  { revalidate: 600 },
);

// Every deposit that has reached the bank, newest first.
export const listLandedPayouts = unstable_cache(
  async (): Promise<PayoutRow[]> => {
    const payouts = await getStripeClient().payouts.list({ status: "paid", limit: 100 }).autoPagingToArray({ limit: 2000 });
    return payouts.map((p) => ({ id: p.id, amount: p.amount / 100, arrivalDate: landingDay(p.arrival_date), status: p.status, method: p.method }));
  },
  ["stripe-landed-payouts"],
  { revalidate: 600 },
);
