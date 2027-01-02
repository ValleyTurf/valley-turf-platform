"use client";

// The five tiles across the top of the Dashboard. Outstanding opens to who
// owes what.
import { useState, type ReactNode } from "react";
import { Chevron } from "@/app/components/Cards";
import { ICONS, type IconName } from "@/app/components/icons";
import Link from "@/app/components/Link";

export type OutstandingInvoiceItem = { id: string; name: string; amount: string; invoiceNumber: string; customerId: string | null };

const BOX = "block w-full min-w-0 rounded-2xl border border-[#ece8dc] bg-white px-2 py-3 text-center shadow-sm";

function Inside({ icon, label, value, note }: { icon: IconName; label: string; value: ReactNode; note: ReactNode }) {
  const Icon = ICONS[icon];
  return (
    <>
      <span className="flex items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-[0.08em] text-[#9c7a20]">
        <Icon size={14} strokeWidth={2} className="hidden shrink-0 sm:block" />
        {label}
      </span>
      <span className="my-0.5 block text-2xl font-bold tabular-nums">{value}</span>
      <span className="flex items-center justify-center gap-1 text-xs text-[#6b705c]">{note}</span>
    </>
  );
}

export default function DashboardTiles({
  outstanding,
  unpaid,
  revenue,
  scheduled,
  deposit,
  newCustomers,
}: {
  // Null: their login doesn't show it.
  outstanding: string | null;
  unpaid: OutstandingInvoiceItem[];
  revenue: { value: string; note: string } | null;
  scheduled: { value: string; note: string };
  deposit: ReactNode | null;
  newCustomers: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none">
        {outstanding !== null && (
          <button
            type="button"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            className={`${BOX} transition hover:border-[#d4af37] ${open ? "border-[#d4af37]" : ""}`}
          >
            <Inside
              icon="file-clock"
              label="Outstanding"
              value={outstanding}
              note={
                <>
                  {unpaid.length} unpaid invoice{unpaid.length === 1 ? "" : "s"}
                  <Chevron className={open ? "rotate-180" : ""} />
                </>
              }
            />
          </button>
        )}
        {revenue && (
          <div className={BOX}>
            <Inside icon="circle-dollar-sign" label="Revenue" {...revenue} />
          </div>
        )}
        <div className={BOX}>
          <Inside icon="calendar-days" label="Scheduled This Month" {...scheduled} />
        </div>
        {deposit && (
          <Link href="/invoices?deposit=open" className={`${BOX} transition hover:border-[#d4af37]`}>
            <span className="flex items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-[0.08em] text-[#9c7a20]">
              Next Stripe Deposit
            </span>
            {deposit}
          </Link>
        )}
        <div className={`${BOX} col-span-2 lg:col-span-1`}>
          <Inside icon="sprout" label="New Customers" value={newCustomers} note="First invoice this month" />
        </div>
      </div>

      {open && (
        <section className="overflow-hidden rounded-2xl border border-[#ece8dc] bg-white shadow-sm">
          <h2 className="px-4 py-3 text-base font-bold">Who Owes What</h2>
          {unpaid.length === 0 && <p className="border-t border-[#eee9dc] px-4 py-3 text-sm text-[#6b705c]">Nothing outstanding right now.</p>}
          {unpaid.map((invoice) => {
            const line = (
              <>
                <span className="min-w-0 truncate">
                  <b>{invoice.name}</b> <span className="text-[#6b705c]">{invoice.invoiceNumber}</span>
                </span>
                <b>{invoice.amount}</b>
              </>
            );
            const look = "flex items-center justify-between gap-3 border-t border-[#eee9dc] px-4 py-2.5 text-sm";
            return invoice.customerId ? (
              <Link key={invoice.id} href={`/customers/${encodeURIComponent(invoice.customerId)}`} className={`${look} hover:bg-[#fbfaf6]`}>
                {line}
              </Link>
            ) : (
              <div key={invoice.id} className={look}>
                {line}
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}
