export const dynamic = "force-dynamic";
export const revalidate = 0;

import { redirect } from "next/navigation";
import Link from "@/app/components/Link";
import { getCurrentPortalUser } from "@/lib/currentPortalUser";
import { loadPortalInvoices } from "@/lib/portalInvoices";
import { listUpcomingVisits, loadPortalPlans } from "@/lib/portalVisits";
import { formatCurrency, formatCurrencyPrecise } from "@/lib/format";
import { PortalShell } from "./PortalShell";

const CARD = "rounded-3xl bg-white p-6 shadow";
const EYEBROW = "text-sm font-semibold uppercase tracking-[0.18em] text-[#9c7a20]";

export default async function PortalHomePage() {
  const customer = await getCurrentPortalUser();

  if (!customer) {
    redirect("/portal/login");
  }

  const [plans, visits, invoices] = await Promise.all([
    loadPortalPlans(customer.jobberClientId),
    listUpcomingVisits(customer.jobberClientId, 3),
    loadPortalInvoices(customer.jobberClientId),
  ]);

  // Same list the Billing page shows, so the two always agree.
  const balance = invoices.reduce((sum, invoice) => sum + invoice.balance, 0);

  return (
    <PortalShell activeHref="/portal" customerName={customer.name}>
      <div className="space-y-4">
        {plans.map((plan) => (
          <section key={`${plan.name}${plan.howOften}${plan.price}`} className={CARD}>
            <p className={EYEBROW}>Your plan</p>
            <p className="mt-2 text-2xl font-bold">{plan.name}</p>
            <p className="mt-1 text-[#6b705c]">
              {plan.price !== null
                ? `${formatCurrency(plan.price)} a visit, ${plan.howOften}`
                : plan.howOften.charAt(0).toUpperCase() + plan.howOften.slice(1)}
            </p>
            {plan.included.length > 0 && (
              <ul className="mt-4 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
                {plan.included.map((item) => (
                  <li key={item}>✓ {item}</li>
                ))}
              </ul>
            )}
          </section>
        ))}

        <section className={CARD}>
          <div className="flex items-baseline justify-between gap-3">
            <p className={EYEBROW}>Coming up</p>
            <Link href="/portal/visits" className="text-sm font-semibold text-[#9c7a20] hover:underline">
              Past visits and photos
            </Link>
          </div>
          {visits.length === 0 ? (
            <p className="mt-3 text-[#6b705c]">Nothing scheduled right now.</p>
          ) : (
            <ul className="mt-2 divide-y divide-[#eee9dc]">
              {visits.map((visit) => (
                <li key={visit.visitId} className="py-3 last:pb-0">
                  <p className="font-bold">{visit.when}</p>
                  <p className="text-sm text-[#6b705c]">{visit.service}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={CARD}>
          <p className={EYEBROW}>Balance</p>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <p className="text-2xl font-bold">
              {balance > 0 ? formatCurrencyPrecise(balance) : "You're all caught up"}
            </p>
            <Link
              href="/portal/billing"
              className={
                balance > 0
                  ? "rounded-xl bg-[#174734] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#226246]"
                  : "text-sm font-semibold text-[#9c7a20] hover:underline"
              }
            >
              {balance > 0 ? "Pay Now" : "Billing"}
            </Link>
          </div>
        </section>

        <section className={CARD}>
          <p className={EYEBROW}>Need something?</p>
          <p className="mt-2">Ask a question, make a change or request an extra cleaning.</p>
          <Link
            href="/portal/messages"
            className="mt-4 inline-block rounded-xl border border-[#174734] px-5 py-2.5 text-sm font-bold transition hover:bg-[#174734] hover:text-white"
          >
            Message Us
          </Link>
        </section>
      </div>
    </PortalShell>
  );
}
