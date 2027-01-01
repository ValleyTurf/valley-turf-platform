// The top of Invoices & Payments: what's billed, what's been collected and
// what Stripe is sending to the bank. Each box is a tab and shows its own
// number. They're still three pages underneath (/invoices, /transactions,
// /revenue/payouts), so old links and who can see what stay the same.
import { Suspense, type ReactNode } from "react";
import Link from "@/app/components/Link";
import { PageHeader, buttonClass } from "@/app/components/ui";
import { ChevronDownIcon, PlusIcon } from "@/app/components/icons";
import { getCurrentUser } from "@/lib/currentUser";
import { formatCurrency } from "@/lib/format";
import { fetchOutstandingInvoices } from "@/lib/outstandingInvoices";
import { isPathAllowedForRole } from "@/lib/permissionRules";
import { getRolePermissions } from "@/lib/permissions";
import { phoenixToday } from "@/lib/phoenixDate";
import { loadPayoutsView } from "@/lib/stripePayouts";
import { getTransactionDateRange } from "@/lib/transactionFormatting";
import { getTransactions } from "@/lib/transactions";

const sum = (values: (number | string | null)[]) => values.reduce<number>((total, value) => total + Number(value ?? 0), 0);

function Figure({ value, note }: { value: string; note: string }) {
  return (
    <>
      <span className="mt-0.5 block text-base font-bold sm:text-2xl sm:leading-8">{value}</span>
      <span className="mt-0.5 block text-[11px] opacity-80 sm:text-xs">{note}</span>
    </>
  );
}

async function Unpaid() {
  const unpaid = await fetchOutstandingInvoices();
  const today = phoenixToday();
  const late = unpaid.filter((invoice) => invoice.due_date && invoice.due_date.slice(0, 10) < today);
  const owed = formatCurrency(sum(late.map((invoice) => invoice.outstanding_balance)));
  const count = unpaid.length === 1 ? "1 invoice" : `${unpaid.length} invoices`;
  const overdue = late.length === 0 ? "none overdue" : late.length < unpaid.length ? `${late.length} overdue (${owed})` : ["", "overdue", "both overdue"][late.length] ?? "all overdue";
  if (unpaid.length === 0) return <Figure value="All paid" note="Nothing outstanding" />;
  return (
    <Figure
      value={`${formatCurrency(sum(unpaid.map((invoice) => invoice.outstanding_balance)))} unpaid`}
      note={`${count}, ${overdue}`}
    />
  );
}

// The same 30 days, and the same list, the Payments tab opens on.
async function Collected() {
  const list = await getTransactions(getTransactionDateRange("last-30-days", new Date(`${phoenixToday()}T00:00:00Z`))).catch(() => null);
  if (!list) return <Figure value="-" note="Couldn't load" />;
  return <Figure value={`${formatCurrency(sum(list.rows.map((row) => row.amount)))} in`} note="Last 30 days" />;
}

async function OnTheWay() {
  const view = await loadPayoutsView();
  if (!view.ok) return <Figure value="-" note="Couldn't reach Stripe" />;
  const day = view.nextArrival && new Date(`${view.nextArrival.arrivalDate}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  return <Figure value={`${formatCurrency(view.onTheWay)} on the way`} note={day ? `Should land ${day}` : view.stillClearing > 0 ? `${formatCurrency(view.stillClearing)} still clearing` : "Nothing waiting at Stripe"} />;
}

const TABS: { key: MoneyTab; label: string; href: string; inside: string; figure: ReactNode }[] = [
  { key: "invoices", label: "Invoices", href: "/invoices", inside: "See who owes what", figure: <Unpaid /> },
  { key: "payments", label: "Payments", href: "/transactions", inside: "See paid with, tips and fees", figure: <Collected /> },
  { key: "deposits", label: "Stripe Deposits", href: "/revenue/payouts", inside: "See deposits to the bank", figure: <OnTheWay /> },
];

export type MoneyTab = "invoices" | "payments" | "deposits";

export default async function MoneyTabs({ on, exportHref }: { on: MoneyTab; exportHref?: string }) {
  const [user, permissions] = await Promise.all([getCurrentUser(), getRolePermissions()]);
  const allowed = (href: string) => Boolean(user && isPathAllowedForRole(href, user.role, permissions));
  // The download follows whatever the Payments tab is showing; from the
  // other tabs it's the last 30 days.
  const last30 = getTransactionDateRange("last-30-days", new Date(`${phoenixToday()}T00:00:00Z`));
  const more = [
    { label: "Log Job Costs", href: "/job-costs" },
    { label: "Ask for a Saved Card", href: "/invoices/migration" },
    { label: "Job Costing Analytics", href: "/job-costing-analytics" },
  ].filter((item) => allowed(item.href));

  return (
    <>
      <PageHeader
        kicker="Financial"
        title="Invoices & Payments"
        actions={
          <>
            {allowed("/invoices/create") && (
              <Link href="/invoices/create" className={buttonClass("primary")}>
                <PlusIcon size={16} /> Create Invoices
              </Link>
            )}
            {(more.length > 0 || allowed("/transactions")) && (
              <details className="relative">
                <summary className={`${buttonClass("secondary")} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
                  More <ChevronDownIcon size={16} />
                </summary>
                <div className="absolute right-0 z-20 mt-2 w-60 overflow-hidden rounded-xl border border-[#ece8dc] bg-white py-1 shadow-lg">
                  {more.map((item) => (
                    <Link key={item.href} href={item.href} className="block px-4 py-2.5 text-sm font-semibold hover:bg-[#faf9f4]">
                      {item.label}
                    </Link>
                  ))}
                  {allowed("/transactions") && (
                    <a href={exportHref ?? `/api/transactions/export?start=${last30.startDate}&end=${last30.endDate}`} className="block px-4 py-2.5 text-sm font-semibold hover:bg-[#faf9f4]">
                      Export CSV
                    </a>
                  )}
                </div>
              </details>
            )}
          </>
        }
      />

      <nav className="grid auto-cols-fr grid-flow-col gap-2 sm:gap-3" aria-label="Invoices and payments">
        {TABS.filter((tab) => allowed(tab.href)).map((tab) => (
          <Link
            key={tab.key}
            href={tab.href}
            aria-current={tab.key === on ? "page" : undefined}
            className={`min-w-0 rounded-2xl border-2 px-1.5 py-3 text-center shadow-sm sm:py-3.5 transition sm:px-4 ${tab.key === on ? "border-[#174734] bg-[#174734] text-white" : "border-[#e3decf] bg-white hover:border-[#174734]"}`}
          >
            <span className={`block text-[10px] font-bold uppercase tracking-wide sm:text-xs sm:tracking-[0.1em] ${tab.key === on ? "text-[#e9d28a]" : "text-[#9c7a20]"}`}>{tab.label}</span>
            <Suspense fallback={<Figure value="..." note="One moment" />}>{tab.figure}</Suspense>
            <span className={`mt-1 block text-[11px] font-bold sm:text-xs ${tab.key === on ? "text-[#e9d28a]" : "underline underline-offset-2"}`}>
              {tab.key === on ? (
                "Showing below"
              ) : (
                <>
                  <span className="sm:hidden">Open</span>
                  <span className="hidden sm:inline">{tab.inside}</span>
                </>
              )}
            </span>
          </Link>
        ))}
      </nav>
    </>
  );
}
