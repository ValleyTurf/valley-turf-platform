export const dynamic = "force-dynamic";
export const revalidate = 0;

// Marketing Analytics: what each channel cost and what it brought in, plus
// taps on our links and QR codes. Used to be two pages, Marketing Return and
// Analytics. Math in lib/marketingReturnLogic.ts, data in
// lib/marketingReturn.ts.
import { Suspense } from "react";
import Link from "@/app/components/Link";
import { CARD, CardRow, OpenCard, Panel } from "@/app/components/Cards";
import { StatTile } from "@/app/components/ui";
import type { IconName } from "@/app/components/icons";
import { addDays } from "@/lib/cashFlowForecastLogic";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { phoenixToday } from "@/lib/phoenixDate";
import { formatCurrency, formatNumber } from "@/lib/format";
import { loadMarketingReturn } from "@/lib/marketingReturn";
import { isPhone, NOT_RECORDED, UNASSIGNED, type ChannelRow } from "@/lib/marketingReturnLogic";
import { listActiveReferralSources } from "@/lib/referralSource";
import { supabaseServer } from "@/lib/supabase-server";
import { NeedsSourceList, SpendMatching } from "./SourceFixes";
import FoundYou from "./FoundYou";

const RANGES = [
  { days: 30, label: "30 Days" },
  { days: 90, label: "90 Days" },
  { days: 180, label: "6 Months" },
  { days: 365, label: "1 Year" },
];

type LinkTaps = { id: string; slug: string; name: string; phones: number; computers: number; lastPhone: string | null };

async function loadLinkTaps(startDate: string): Promise<LinkTaps[]> {
  const [campaigns, scans] = await Promise.all([
    supabaseServer.from("campaigns").select("id, slug, name, alias"),
    fetchAllRows<{ campaign_id: string | null; scanned_at: string; user_agent: string | null }>((from, to) =>
      supabaseServer
        .from("scans")
        .select("campaign_id, scanned_at, user_agent")
        .gte("scanned_at", `${startDate}T00:00:00-07:00`)
        .order("scanned_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
  ]);
  if (campaigns.error) throw new Error(campaigns.error.message);

  return (campaigns.data ?? [])
    .map((campaign) => {
      const taps = scans.data.filter((scan) => scan.campaign_id === campaign.id);
      const phones = taps.filter((scan) => isPhone(scan.user_agent));
      return {
        id: campaign.id as string,
        slug: campaign.slug as string,
        name: (campaign.alias || campaign.name || campaign.slug) as string,
        phones: phones.length,
        computers: taps.length - phones.length,
        lastPhone: phones[0]?.scanned_at ?? null,
      };
    })
    .sort((a, b) => b.phones - a.phones || b.computers - a.computers || a.name.localeCompare(b.name));
}

const count = (n: number, one: string, many = `${one}s`) => `${formatNumber(n)} ${n === 1 ? one : many}`;
const perDollar = (value: number | null) => (value === null ? "-" : `$${value.toFixed(2)}`);
const monthName = (month: string) =>
  new Date(`${month}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
const dayName = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Phoenix" });

export default async function MarketingAnalyticsPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const params = await searchParams;
  const requested = Number(params.days);
  const days = RANGES.some((r) => r.days === requested) ? requested : 90;

  const [data, sourceOptions, links] = await Promise.all([
    loadMarketingReturn(days),
    listActiveReferralSources(),
    loadLinkTaps(addDays(phoenixToday(), -days)),
  ]);
  const { total } = data;
  // People with no source have their own list, and unmatched spend is under
  // Where Spend Goes.
  const channels = data.rows
    .filter((row) => row.channel !== NOT_RECORDED && row.channel !== UNASSIGNED)
    .sort((a, b) => b.revenue - a.revenue || b.spend - a.spend || b.leads - a.leads);
  const mostInAMonth = Math.max(1, ...data.months.map((month) => month.customers));

  const tiles: { label: string; value: string; hint: string; icon: IconName }[] = [
    { label: "Spend", value: formatCurrency(total.spend), hint: "Marketing expenses", icon: "megaphone" },
    { label: "Leads", value: formatNumber(total.leads), hint: "Quote requests and sign-ups", icon: "mail" },
    { label: "New Customers", value: formatNumber(total.customers), hint: "First invoice in this time", icon: "users" },
    { label: "Their Revenue", value: formatCurrency(total.revenue), hint: "Invoiced so far", icon: "trending-up" },
    { label: "Cost per Customer", value: total.costPerCustomer === null ? "-" : formatCurrency(total.costPerCustomer), hint: "Spend over new customers", icon: "banknote" },
    { label: "Revenue per $1", value: perDollar(total.returnPerDollar), hint: "Every new customer counted", icon: "circle-dollar-sign" },
  ];

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-[1800px]">
        <header className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#9c7a20]">Marketing</p>
            <h1 className="mt-2 text-3xl font-bold sm:text-4xl">Marketing Analytics</h1>
          </div>

          <div className="flex flex-wrap gap-2">
            {RANGES.map((range) => (
              <Link
                key={range.days}
                href={`/revenue/marketing-return?days=${range.days}`}
                scroll={false}
                className={`rounded-xl border px-3 py-1.5 text-sm font-bold transition ${
                  range.days === days
                    ? "border-[#d4af37] bg-[#d4af37] text-[#174734]"
                    : "border-[#d8d3c6] bg-white text-[#6b705c] hover:border-[#d4af37]"
                }`}
              >
                {range.label}
              </Link>
            ))}
          </div>
        </header>

        <section className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {tiles.map((tile) => (
            <StatTile key={tile.label} center {...tile} />
          ))}
        </section>

        <section className="mt-4 grid gap-4 xl:grid-cols-3">
          <Panel title="By Channel">
            {channels.map((row) => (
              <ChannelCard
                key={row.channel}
                row={row}
                name={data.labels[row.channel] ?? row.channel}
                customers={data.customersByChannel[row.channel] ?? []}
              />
            ))}
            {channels.length === 0 && (
              <p className="rounded-xl bg-[#f7f6f1] px-3 py-4 text-sm text-[#6b705c]">Nothing with a source in this timeframe.</p>
            )}
          </Panel>

          <NeedsSourceList key={`${days}-${data.needsSource.length}`} customers={data.needsSource} options={sourceOptions} />

          <Panel
            title="Links & QR Codes"
            actions={
              <Link
                href="/codes"
                className="-my-1 shrink-0 rounded-lg border border-[#174734] px-3 py-1.5 text-xs font-bold text-[#174734] transition hover:bg-[#174734] hover:text-white"
              >
                Manage
              </Link>
            }
          >
            {links.map((link) => (
              <Link key={link.id} href={`/campaigns/${link.slug}`} className={`block ${CARD}`}>
                <CardRow
                  title={link.name}
                  sub={
                    [
                      link.lastPhone && `last ${dayName(link.lastPhone)}`,
                      link.computers > 0 && `${formatNumber(link.computers)} more, likely ${link.computers === 1 ? "a bot" : "bots"}`,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "No taps in this timeframe"
                  }
                  value={count(link.phones, "tap")}
                />
              </Link>
            ))}
            {links.length === 0 && (
              <p className="rounded-xl bg-[#f7f6f1] px-3 py-4 text-sm text-[#6b705c]">No links or QR codes yet.</p>
            )}
          </Panel>
        </section>

        <section className="mt-4 grid gap-4 xl:grid-cols-3">
          <article className="min-w-0 rounded-2xl bg-white p-4 shadow sm:p-5 xl:col-span-2">
            <h2 className="text-lg font-bold">New Customers, Last 12 Months</h2>
            <div className="mt-4 space-y-3">
              {data.months.map((month) => (
                <div key={month.month} className="grid grid-cols-[4.5rem_1fr_auto] items-center gap-3 text-sm">
                  <p className="font-bold">{monthName(month.month)}</p>
                  <div className="h-4 overflow-hidden rounded-full bg-[#eeeae0]">
                    <div className="h-full bg-[#174734]" style={{ width: `${(month.customers / mostInAMonth) * 100}%` }} />
                  </div>
                  <p className="flex items-baseline text-right tabular-nums">
                    <b className="w-8">{formatNumber(month.customers)}</b>
                    <span className="hidden w-32 text-xs text-[#6b705c] sm:inline">{formatCurrency(month.revenue)} so far</span>
                  </p>
                </div>
              ))}
            </div>
          </article>

          <SpendMatching unmatched={data.unassignedVendors} rules={data.spendRules} options={sourceOptions} labels={data.labels} />
        </section>

        <div className="mt-4">
          <Suspense fallback={<div className="h-14 rounded-2xl bg-white shadow" />}>
            <FoundYou />
          </Suspense>
        </div>
      </div>
    </main>
  );
}

function ChannelCard({
  row,
  name,
  customers,
}: {
  row: ChannelRow;
  name: string;
  customers: { clientId: string; name: string; revenue: number }[];
}) {
  const card = {
    title: name,
    sub: [
      (row.customers > 0 || row.leads === 0) && count(row.customers, "customer"),
      row.leads > 0 && count(row.leads, "lead"),
      row.spend > 0 && `${formatCurrency(row.spend)} spent`,
    ]
      .filter(Boolean)
      .join(" · "),
    value: formatCurrency(row.revenue),
    note:
      row.returnPerDollar === null ? undefined : (
        <span className={`font-semibold ${row.returnPerDollar >= 1 ? "text-green-700" : "text-red-700"}`}>
          {perDollar(row.returnPerDollar)} per $1
        </span>
      ),
  };
  const costs =
    row.spend > 0
      ? [
          row.costPerCustomer !== null && `${formatCurrency(row.costPerCustomer)} per customer`,
          row.costPerLead !== null && `${formatCurrency(row.costPerLead)} per lead`,
        ].filter(Boolean)
      : [];

  if (customers.length === 0 && costs.length === 0) {
    return (
      <div className={CARD}>
        <CardRow {...card} />
      </div>
    );
  }

  return (
    <OpenCard {...card}>
      {costs.length > 0 && <p className="py-1 text-xs text-[#6b705c]">{costs.join(" · ")}</p>}
      <div className="max-h-72 overflow-y-auto">
        {customers.map((customer) => (
          <Link
            key={customer.clientId}
            href={`/customers/${encodeURIComponent(customer.clientId)}`}
            className="flex items-center justify-between gap-3 py-1 hover:underline"
          >
            <span className="min-w-0 truncate font-semibold">{customer.name}</span>
            <span className="shrink-0 text-[#6b705c]">{formatCurrency(customer.revenue)}</span>
          </Link>
        ))}
      </div>
    </OpenCard>
  );
}
