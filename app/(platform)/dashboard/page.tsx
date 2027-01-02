export const dynamic = "force-dynamic";
export const revalidate = 0;

// The key numbers, what needs him today and what's coming up, then the month
// (redone 2027-01-02 to his mockup). Needs You checks the most places, so it
// fills in after the rest.
import { Suspense, type ReactNode } from "react";
import DashboardTiles from "@/app/components/dashboard/DashboardTiles";
import Link from "@/app/components/Link";
import { PageHeader, PageShell, buttonClass } from "@/app/components/ui";
import { getDashboardData, type ComingDay, type DashboardData } from "@/lib/dashboardData";
import { formatCurrency, formatNumber, formatPercent } from "@/lib/format";
import { getAccess } from "@/lib/access";
import { loadNeeds } from "@/lib/needsYou";
import type { Need } from "@/lib/needsYouLogic";
import { fetchOutstandingInvoices } from "@/lib/outstandingInvoices";
import { phoenixToday } from "@/lib/phoenixDate";
import { startEarly } from "@/lib/startEarly";
import { loadPayoutsView } from "@/lib/stripePayouts";
import NeedsYou, { NeedsYouWaiting } from "./NeedsYou";

const BOX = "min-w-0 overflow-hidden rounded-2xl border border-[#ece8dc] bg-white shadow-sm";
const SHOWN = 8;
const WEEKDAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
const TODAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" });

function comparedTo(current: number, previous: number): string {
  if (previous === 0) return current === 0 ? "Same as last month to date" : "Nothing by this day last month";
  const change = Math.round(((current - previous) / previous) * 100);
  return change === 0 ? "Same as last month to date" : `${change > 0 ? "Up" : "Down"} ${Math.abs(change)}% vs last month to date`;
}

// Comes from Stripe itself, the slowest thing here.
async function NextDeposit({ payouts: loading }: { payouts: Promise<Awaited<ReturnType<typeof loadPayoutsView>> | null> }) {
  const payouts = await loading;
  if (!payouts?.ok) return <span className="mt-2 block text-xs text-[#6b705c]">Stripe not reachable right now</span>;
  const next = payouts.nextArrival;
  const clearing = payouts.stillClearing > 0 ? `${formatCurrency(payouts.stillClearing)} still clearing` : null;
  return (
    <>
      <span className="my-0.5 block text-2xl font-bold tabular-nums">{formatCurrency(next ? next.amount : payouts.stillClearing)}</span>
      <span className="block text-xs text-[#6b705c]">
        {next ? [`Arrives ${WEEKDAY.format(Date.parse(next.arrivalDate))}`, clearing].filter(Boolean).join(", ") : "Still clearing"}
      </span>
    </>
  );
}

// Needs You without what their login can't open.
async function whatTheyCanDo(loading: Promise<Need[]>): Promise<Need[]> {
  const [needs, { can, canOpen }] = await Promise.all([loading, getAccess()]);
  return needs.filter(({ href }) => (/^https?:|tab=billing|^\/invoices/.test(href) ? can("invoices") && can("show_billing") : canOpen(href)));
}

export default async function DashboardPage() {
  const payouts = startEarly(loadPayoutsView().catch(() => null));
  const unpaid = startEarly(fetchOutstandingInvoices());
  const needs = startEarly(whatTheyCanDo(loadNeeds(unpaid)));
  const today = phoenixToday();
  const { can, canOpen } = await getAccess();
  const [prices, billing] = [can("show_prices"), can("show_billing")];

  let data: DashboardData;
  try {
    data = await getDashboardData(unpaid);
  } catch (error) {
    return (
      <PageShell>
        <PageHeader title="Dashboard" />
        <section className={`${BOX} p-5`}>
          <p className="font-bold">Dashboard could not be loaded</p>
          <p className="mt-2 text-sm text-[#6b705c]">{error instanceof Error ? error.message : "Try again in a moment."}</p>
          <Link href="/dashboard" className={`${buttonClass("primary")} mt-4`}>
            Try Again
          </Link>
        </section>
      </PageShell>
    );
  }

  return (
    <PageShell>
      <PageHeader kicker={TODAY.format(Date.parse(today))} title="Dashboard" />

      <div className="space-y-3">
        <DashboardTiles
          outstanding={billing ? formatCurrency(data.outstandingTotal) : null}
          unpaid={billing ? data.outstandingInvoices : []}
          revenue={
            !billing || !can("revenue")
              ? null
              : { value: formatCurrency(data.revenueThisMonth), note: comparedTo(data.revenueThisMonth, data.revenueLastMonthToDate) }
          }
          scheduled={{
            value: prices ? formatCurrency(data.scheduledMonthTotal) : formatNumber(data.scheduledMonthCount),
            note: prices ? `${formatNumber(data.scheduledMonthCount)} ${data.scheduledMonthCount === 1 ? "visit" : "visits"}` : "Visits",
          }}
          deposit={
            !billing ? null : (
              <Suspense fallback={<span className="mx-auto mt-2 block h-9 w-24 animate-pulse rounded-lg bg-[#eeece4]" />}>
                <NextDeposit payouts={payouts} />
              </Suspense>
            )
          }
          newCustomers={formatNumber(data.newCustomersThisMonth)}
        />

        <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
          <Suspense fallback={<NeedsYouWaiting />}>
            <NeedsYou needs={needs} />
          </Suspense>
          <ComingUp days={data.coming} prices={prices} />
        </div>

        <div className="grid gap-3 lg:auto-cols-fr lg:grid-flow-col">
          {prices && (
            <>
              <section className={`${BOX} p-4`}>
                <h2 className="text-[15px] font-bold">Scheduled by Week</h2>
                <div className="mt-3 flex h-[124px] items-end gap-2.5">
                  {data.weekBars.map((week) => (
                    <div key={week.label} className="flex min-w-0 flex-1 flex-col items-center gap-1 text-xs">
                      <b>{formatCurrency(week.total)}</b>
                      <span className="w-full max-w-[56px] rounded-b-sm rounded-t-md bg-[#174734]" style={{ height: week.height }} />
                      {week.rangeLabel}
                    </div>
                  ))}
                </div>
              </section>

              <section className={`${BOX} p-4`}>
                <h2 className="text-[15px] font-bold">One-Off vs Recurring, This Month</h2>
                <div className="mb-2 mt-3 h-2 overflow-hidden rounded-full bg-[#174734]">
                  <div className="h-2 bg-[#d4af37]" style={{ width: `${data.scheduledMonthCount > 0 ? data.oneOffPercent : 0}%` }} />
                </div>
                <Fact name={`Recurring visits, ${formatNumber(data.recurringVisitCount)} (${data.recurringPercent}%)`}>
                  {formatCurrency(data.recurringTotal)}
                </Fact>
                <Fact name={`One-off jobs, ${formatNumber(data.oneOffJobCount)} (${data.oneOffPercent}%)`}>{formatCurrency(data.oneOffTotal)}</Fact>
                <Fact name="Average job">{formatCurrency(data.avgJobValueOverall)}</Fact>
                <Fact name="Average recurring visit">{formatCurrency(data.avgJobValueRecurring)}</Fact>
                <Fact name="Average one-off job">{formatCurrency(data.avgJobValueOneOff)}</Fact>
              </section>
            </>
          )}

          {canOpen("/leads") && (
            <section className={`${BOX} p-4`}>
              <h2 className="mb-2 text-[15px] font-bold">
                <Link href="/leads" className="hover:underline">
                  Leads and Quotes
                </Link>
              </h2>
              <Fact name="New leads, this week and month">
                {formatNumber(data.leadsThisWeekCount)}, {formatNumber(data.leadsThisMonthCount)}
              </Fact>
              <Fact name="New quotes, this week and month">
                {formatNumber(data.quotesThisWeekCount)}, {formatNumber(data.quotesThisMonthCount)}
                {prices && ` (${formatCurrency(data.quotesThisMonthValue)})`}
              </Fact>
              <Fact name="Quotes waiting on an answer">{formatNumber(data.quotesAwaitingResponse)}</Fact>
              <Fact name="Accepted this month">
                {data.quoteAcceptanceRate === null ? "-" : formatPercent(data.quoteAcceptanceRate, { decimals: 0 })}
              </Fact>
              <Fact name="QR and link taps: today, week, month">
                {[data.scansToday, data.scansWeek, data.scansMtd].map((taps) => formatNumber(taps)).join(", ")}
              </Fact>
            </section>
          )}
        </div>
      </div>
    </PageShell>
  );
}

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <p className="flex justify-between gap-3 border-t border-[#eee9dc] py-1.5 text-[13.5px] first-of-type:border-0">
      <span className="text-[#6b705c]">{name}</span>
      <b className="text-right tabular-nums">{children}</b>
    </p>
  );
}

function ComingUp({ days, prices }: { days: ComingDay[]; prices: boolean }) {
  return (
    <section className={BOX}>
      <h2 className="px-4 py-3 text-[17px] font-bold">Coming Up</h2>
      {days.map(({ day, total, visits }, index) => (
        <Link key={day} href={`/schedule?view=day&date=${day}`} className="block border-t border-[#eee9dc] px-4 py-2.5 hover:bg-[#fbfaf6]">
          <span className="flex justify-between gap-3 text-sm">
            <b>{index === 0 ? "Today" : index === 1 ? "Tomorrow" : WEEKDAY.format(Date.parse(day))}</b>
            {visits.length > 0 ? (
              <b>
                {visits.length} {visits.length === 1 ? "visit" : "visits"}
                {prices && `, ${formatCurrency(total)}`}
              </b>
            ) : (
              <span className="text-[#6b705c]">Nothing booked</span>
            )}
          </span>
          {visits.slice(0, SHOWN).map((visit) => (
            <span key={visit.id} className="mt-1 flex justify-between gap-3 text-[13px] text-[#6b705c]">
              <span className="min-w-0 truncate">
                {visit.name}, {visit.service}
              </span>
              <span className="shrink-0">{visit.when}</span>
            </span>
          ))}
          {visits.length > SHOWN && <span className="mt-1 block text-[13px] text-[#6b705c]">and {visits.length - SHOWN} more</span>}
        </Link>
      ))}
    </section>
  );
}
