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
      <span className="mt-0.5 block text-base font-bold sm:text-2xl">{value}</span>
      <span className="mt-0.5 block text-[11px] text-[#6b705c] sm:text-xs">{note}</span>
    </>
  );
}

async function Unpaid() {
  const unpaid = await fetchOutstandingInvoices();
  const today = phoenixToday();
  const overdue = unpaid.filter((invoice) => invoice.due_date && invoice.due_date.slice(0, 10) < today).length;
  if (unpaid.length === 0) return <Figure value="All paid" note="Nothing outstanding" />;
  return (
    <Figure
      value={`${formatCurrency(sum(unpaid.map((invoice) => invoice.outstanding_balance)))} unpaid`}
      note={`${unpaid.length} ${unpaid.length === 1 ? "invoice" : "invoices"}, ${overdue} overdue`}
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
  return <Figure value={`${formatCurrency(view.onTheWay)} on the way`} note={day ? `Next lands ${day}` : `${formatCurrency(view.stillClearing)} still clearing`} />;
}

const TABS: { key: MoneyTab; label: string; href: string; figure: ReactNode }[] = [
  { key: "invoices", label: "Invoices", href: "/invoices", figure: <Unpaid /> },
  { key: "payments", label: "Payments", href: "/transactions", figure: <Collected /> },
  { key: "deposits", label: "Stripe Deposits", href: "/revenue/payouts", figure: <OnTheWay /> },
];

export type MoneyTab = "invoices" | "payments" | "deposits";

export default async function MoneyTabs({ on }: { on: MoneyTab }) {
  const [user, permissions] = await Promise.all([getCurrentUser(), getRolePermissions()]);
  const allowed = (href: string) => Boolean(user && isPathAllowedForRole(href, user.role, permissions));
  const more = [
    { label: "Ask for a Saved Card", href: "/invoices/migration" },
    { label: "Job Costing Analytics", href: "/job-costing-analytics" },
    { label: "Match Bank Deposits", href: "/reconciliation/deposits" },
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
            {allowed("/job-costs") && (
              <Link href="/job-costs" className={buttonClass("secondary")}>
                Log Job Costs
              </Link>
            )}
            {more.length > 0 && (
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
            className={`min-w-0 rounded-2xl border-2 bg-white px-1.5 py-3 text-center shadow-sm transition sm:px-4 ${tab.key === on ? "border-[#174734]" : "border-transparent hover:border-[#d4af37]"}`}
          >
            <span className={`block text-[10px] font-bold uppercase tracking-wide sm:text-xs sm:tracking-[0.1em] ${tab.key === on ? "text-[#174734]" : "text-[#9c7a20]"}`}>{tab.label}</span>
            <Suspense fallback={<Figure value="..." note="One moment" />}>{tab.figure}</Suspense>
          </Link>
        ))}
      </nav>
    </>
  );
}
