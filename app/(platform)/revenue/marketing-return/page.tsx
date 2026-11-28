export const dynamic = "force-dynamic";
export const revalidate = 0;

// Marketing return: what each channel cost and what it brought in. Math in
// lib/marketingReturnLogic.ts, data in lib/marketingReturn.ts.
import Link from "next/link";
import { formatCurrency } from "@/lib/format";
import { loadMarketingReturn } from "@/lib/marketingReturn";
import { NOT_RECORDED, UNASSIGNED } from "@/lib/marketingReturnLogic";

const RANGES = [
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: 180, label: "6 months" },
  { days: 365, label: "1 year" },
];

function money(value: number | null): string {
  return value === null ? "-" : formatCurrency(value);
}

export default async function MarketingReturnPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>;
}) {
  const params = await searchParams;
  const requested = Number(params.days);
  const days = RANGES.some((r) => r.days === requested) ? requested : 90;

  const data = await loadMarketingReturn(days);
  const label = (channel: string) => data.labels[channel] ?? channel;
  const recorded = data.rows.filter((r) => r.channel !== NOT_RECORDED && r.channel !== UNASSIGNED);
  const notRecorded = data.rows.find((r) => r.channel === NOT_RECORDED);

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.3em] text-[#9c7a20]">
              Valley Turf Revival OS
            </p>
            <h1 className="mt-2 text-3xl font-bold sm:text-4xl">Marketing Return</h1>
            <p className="mt-2 max-w-2xl text-[#6b705c]">
              What you spent on each channel, the leads and new customers it produced, and what those
              customers have paid since. Last {days} days.
            </p>
          </div>
          <Link
            href="/revenue"
            className="rounded-xl border border-[#174734] px-5 py-3 text-center text-sm font-bold transition hover:bg-white"
          >
            Back to Financials
          </Link>
        </header>

        <div className="flex flex-wrap gap-2">
          {RANGES.map((r) => (
            <Link
              key={r.days}
              href={`/revenue/marketing-return?days=${r.days}`}
              className={`rounded-full px-4 py-2 text-sm font-bold ${
                r.days === days ? "bg-[#174734] text-white" : "border border-[#174734] hover:bg-white"
              }`}
            >
              {r.label}
            </Link>
          ))}
        </div>

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl bg-white p-5 shadow">
            <p className="text-xs font-bold uppercase text-[#9c7a20]">Marketing spend</p>
            <p className="mt-2 text-2xl font-bold">{formatCurrency(data.total.spend)}</p>
          </div>
          <div className="rounded-2xl bg-white p-5 shadow">
            <p className="text-xs font-bold uppercase text-[#9c7a20]">New customers</p>
            <p className="mt-2 text-2xl font-bold">{data.total.customers}</p>
          </div>
          <div className="rounded-2xl bg-white p-5 shadow">
            <p className="text-xs font-bold uppercase text-[#9c7a20]">Cost per new customer</p>
            <p className="mt-2 text-2xl font-bold">{money(data.total.costPerCustomer)}</p>
          </div>
          <div className="rounded-2xl bg-white p-5 shadow">
            <p className="text-xs font-bold uppercase text-[#9c7a20]">Revenue per $1 spent</p>
            <p className="mt-2 text-2xl font-bold">
              {data.total.returnPerDollar === null ? "-" : `$${data.total.returnPerDollar.toFixed(2)}`}
            </p>
          </div>
        </section>

        <section className="overflow-x-auto rounded-3xl bg-white p-5 shadow sm:p-8">
          <h2 className="text-lg font-bold">By channel</h2>
          <table className="mt-4 w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#e7e2d5] text-xs uppercase text-[#9c7a20]">
                <th className="py-2 pr-3">Channel</th>
                <th className="py-2 pr-3 text-right">Spend</th>
                <th className="py-2 pr-3 text-right">Leads</th>
                <th className="py-2 pr-3 text-right">New customers</th>
                <th className="py-2 pr-3 text-right">Revenue so far</th>
                <th className="py-2 pr-3 text-right">Cost / lead</th>
                <th className="py-2 pr-3 text-right">Cost / customer</th>
                <th className="py-2 text-right">Revenue per $1</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row) => (
                <tr key={row.channel} className="border-b border-[#f0ead9]">
                  <td className="py-2 pr-3 font-semibold">{label(row.channel)}</td>
                  <td className="py-2 pr-3 text-right">{money(row.spend || null)}</td>
                  <td className="py-2 pr-3 text-right">{row.leads}</td>
                  <td className="py-2 pr-3 text-right">{row.customers}</td>
                  <td className="py-2 pr-3 text-right">{money(row.revenue || null)}</td>
                  <td className="py-2 pr-3 text-right">{money(row.costPerLead)}</td>
                  <td className="py-2 pr-3 text-right">{money(row.costPerCustomer)}</td>
                  <td className="py-2 text-right">
                    {row.returnPerDollar === null ? "-" : `$${row.returnPerDollar.toFixed(2)}`}
                  </td>
                </tr>
              ))}
              <tr className="font-bold">
                <td className="py-2 pr-3">Total</td>
                <td className="py-2 pr-3 text-right">{money(data.total.spend)}</td>
                <td className="py-2 pr-3 text-right">{data.total.leads}</td>
                <td className="py-2 pr-3 text-right">{data.total.customers}</td>
                <td className="py-2 pr-3 text-right">{money(data.total.revenue)}</td>
                <td className="py-2 pr-3 text-right">{money(data.total.costPerLead)}</td>
                <td className="py-2 pr-3 text-right">{money(data.total.costPerCustomer)}</td>
                <td className="py-2 text-right">
                  {data.total.returnPerDollar === null ? "-" : `$${data.total.returnPerDollar.toFixed(2)}`}
                </td>
              </tr>
            </tbody>
          </table>
          {recorded.length === 0 && (
            <p className="mt-3 text-sm text-[#6b705c]">
              No channel data yet. As new leads and customers come in with a source, they will show here.
            </p>
          )}
        </section>

        <section className="rounded-3xl bg-white p-5 shadow sm:p-8">
          <h2 className="text-lg font-bold">Reading this page</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-[#4b5043]">
            <li>
              A new customer is someone whose first invoice fell in this window. Revenue so far is
              everything they were invoiced from the start of the window until today, so recent
              customers still have more to come.
            </li>
            <li>
              Spend comes from expenses in the Marketing &amp; Advertising category, matched to a channel
              by vendor name (Google, Facebook, Nextdoor, print shops and so on).
            </li>
            <li>
              {notRecorded && notRecorded.customers > 0
                ? `${notRecorded.customers} new customer${notRecorded.customers === 1 ? "" : "s"} (${formatCurrency(notRecorded.revenue)}) and ${notRecorded.leads} lead${notRecorded.leads === 1 ? "" : "s"} have no source recorded, so no channel gets credit for them. `
                : ""}
              {data.hasHowHeard
                ? "The website quote form now asks how people heard about you. For customers who call, set Referral Source when you add them."
                : "Run migration 128 so the quote form can save how people heard about you."}
            </li>
            <li>Small numbers swing a lot. Judge a channel on at least a few months and several customers.</li>
          </ul>

          {data.unassignedVendors.length > 0 && (
            <div className="mt-5">
              <p className="text-sm font-bold">Marketing spend not matched to a channel</p>
              <ul className="mt-2 space-y-1 text-sm text-[#4b5043]">
                {data.unassignedVendors.map((v) => (
                  <li key={v.vendor}>
                    {v.vendor}: {formatCurrency(v.amount)}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-[#6b705c]">
                These are counted in the total spend. Tell me which channel each belongs to and I will add
                a rule.
              </p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
