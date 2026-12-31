export const dynamic = "force-dynamic";
export const revalidate = 0;

// Everything about money in one place: what's owed, autopay, payments with
// receipts, and past invoices.
import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getPaymentMethodByClientId } from "@/lib/autopay";
import { getCurrentPortalUser } from "@/lib/currentPortalUser";
import { formatCurrencyPrecise, formatDateOnly } from "@/lib/format";
import { methodLabel } from "@/lib/paymentMethodLabel";
import { loadPortalInvoices, type PortalInvoice } from "@/lib/portalInvoices";
import { loadPortalPayments } from "@/lib/portalPayments";
import { paymentStateLabel, receiptNumber, type PortalPayment } from "@/lib/portalPaymentsLogic";
import { PortalShell } from "../PortalShell";
import { disablePortalAutopay, enablePortalAutopay, startPortalAutopaySetup } from "./actions";

const CARD = "rounded-3xl bg-white p-6 shadow";
const EMPTY = "mt-4 rounded-2xl bg-[#f7f6f1] p-4 text-sm text-[#6b705c]";
const SHOWN = 4;

const STATE_STYLE: Record<string, string> = {
  paid: "bg-[#e6f0e9] text-[#174734]",
  partially_refunded: "bg-[#fdf3dc] text-[#7a5a12]",
  refunded: "bg-[#f1eee4] text-[#6b705c]",
  refund: "bg-[#f1eee4] text-[#6b705c]",
  failed: "bg-[#fbe9e7] text-[#9a2f22]",
};

function InvoiceCard({ invoice }: { invoice: PortalInvoice }) {
  return (
                <div
                  className="rounded-2xl border border-[#e7e2d5] p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-bold">
                        Invoice #{invoice.invoiceNumber || "—"}
                      </p>
                      <p className="mt-1 text-sm text-[#6b705c]">
                        Issued {formatDateOnly(invoice.issueDate)}
                        {invoice.dueDate
                          ? ` · Due ${formatDateOnly(invoice.dueDate)}`
                          : ""}
                      </p>
                    </div>

                    <div className="shrink-0 text-right">
                      <p className="text-lg font-bold">
                        {formatCurrencyPrecise(invoice.total)}
                      </p>
                      {invoice.balanceLabel === "due" ? (
                        <p className="text-sm font-semibold text-[#9c7a20]">
                          {formatCurrencyPrecise(invoice.balance)} due
                        </p>
                      ) : invoice.balanceLabel === "paid" ? (
                        <p className="text-sm font-semibold text-green-700">
                          Paid in full
                        </p>
                      ) : (
                        <p className="text-sm font-semibold text-[#6b705c]">
                          No balance due
                        </p>
                      )}
                    </div>
                  </div>

                  {invoice.balance > 0 && invoice.payUrl ? (
                    <a
                      href={invoice.payUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-4 inline-block rounded-xl bg-[#174734] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#226246]"
                    >
                      Pay Now →
                    </a>
                  ) : null}

                  {invoice.balance > 0 && !invoice.payUrl ? (
                    <p className="mt-3 text-xs text-[#6b705c]">
                      Online payment link isn&apos;t available for this
                      invoice yet — contact us to pay.
                    </p>
                  ) : null}
                </div>
  );
}

function PaymentCard({ payment }: { payment: PortalPayment }) {
  return (
              <div className="rounded-2xl border border-[#e7e2d5] p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-bold">
                      {payment.state === "refund" ? "Refund" : "Payment"}
                      {payment.invoiceNumber ? ` · Invoice #${payment.invoiceNumber}` : ""}
                    </p>
                    <p className="mt-1 text-sm text-[#6b705c]">
                      {formatDateOnly(payment.date)} · {payment.methodLabel}
                    </p>
                    {payment.tip > 0 ? (
                      <p className="mt-1 text-sm text-[#6b705c]">
                        Includes {formatCurrencyPrecise(payment.tip)} tip
                      </p>
                    ) : null}
                  </div>

                  <div className="text-right">
                    <p className="text-lg font-bold">
                      {payment.state === "refund" ? "-" : ""}
                      {formatCurrencyPrecise(payment.amount)}
                    </p>
                    <span
                      className={`mt-1 inline-block rounded-full px-3 py-1 text-xs font-bold ${
                        STATE_STYLE[payment.state] ?? STATE_STYLE.paid
                      }`}
                    >
                      {paymentStateLabel(payment.state)}
                    </span>
                  </div>
                </div>

                {payment.refundedAmount > 0 && payment.state !== "refund" ? (
                  <p className="mt-2 text-sm text-[#6b705c]">
                    {formatCurrencyPrecise(payment.refundedAmount)} of this was refunded to your original payment method.
                  </p>
                ) : null}

                {payment.state === "failed" ? (
                  <p className="mt-2 text-sm text-[#9a2f22]">
                    This attempt didn&apos;t go through, so you were not charged. Give us a call and we&apos;ll sort it out.
                  </p>
                ) : null}

                {payment.receiptAvailable ? (
                  <a
                    href={`/portal/receipts/${encodeURIComponent(payment.id)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 inline-block rounded-full border border-[#174734] px-4 py-2 text-sm font-bold text-[#174734]"
                  >
                    Download receipt ({receiptNumber(payment.id)})
                  </a>
                ) : null}
              </div>
  );
}

// The first few, with the rest a tap away.
function ShortList({ items, more }: { items: ReactNode[]; more: string }) {
  return (
    <div className="mt-4 space-y-3">
      {items.slice(0, SHOWN)}
      {items.length > SHOWN && (
        <details>
          <summary className="cursor-pointer py-1 text-sm font-semibold text-[#9c7a20]">
            {more} ({items.length - SHOWN})
          </summary>
          <div className="mt-3 space-y-3">{items.slice(SHOWN)}</div>
        </details>
      )}
    </div>
  );
}

export default async function PortalBillingPage({
  searchParams,
}: {
  searchParams: Promise<{ setup?: string; error?: string }>;
}) {
  const customer = await getCurrentPortalUser();

  if (!customer) {
    redirect("/portal/login");
  }

  const [{ setup, error }, invoices, payments, paymentMethod] = await Promise.all([
    searchParams,
    loadPortalInvoices(customer.jobberClientId),
    loadPortalPayments(customer.jobberClientId),
    getPaymentMethodByClientId(customer.jobberClientId),
  ]);
  const hasCard = Boolean(paymentMethod?.stripePaymentMethodId);
  const open = invoices.filter((invoice) => invoice.balance > 0);
  const past = invoices.filter((invoice) => invoice.balance <= 0);
  const balance = open.reduce((sum, invoice) => sum + invoice.balance, 0);

  return (
    <PortalShell activeHref="/portal/billing" customerName={customer.name}>
      <div className="space-y-4">
        {setup === "1" && (
          <p className="rounded-xl bg-green-50 p-4 text-sm font-semibold text-green-800">
            Saved! It may take a minute to show below. If your bank asks you to confirm the account with two small
            deposits, autopay turns on once you have confirmed them.
          </p>
        )}
        {error && <p className="rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-700">{error}</p>}

        <section className={CARD}>
          <h2 className="text-lg font-bold">Balance</h2>
          <p className="mt-1 text-3xl font-bold">{formatCurrencyPrecise(balance)}</p>
          {open.length === 0 ? (
            <p className="mt-1 text-sm text-[#6b705c]">You&apos;re all caught up.</p>
          ) : (
            <div className="mt-4 space-y-3">
              {open.map((invoice) => (
                <InvoiceCard key={invoice.key} invoice={invoice} />
              ))}
            </div>
          )}
        </section>

        <section id="autopay" className={CARD}>
          <h2 className="text-lg font-bold">Autopay</h2>
          <p className="mt-1 text-sm text-[#6b705c]">
            {paymentMethod?.autopayEnabled
              ? "New invoices are paid for you. You can turn this off any time."
              : "Save a card or bank account and we'll pay new invoices for you, along with any you owe now. You can turn it off any time."}
          </p>

        <div className="mt-4 rounded-2xl border border-[#e7e2d5] p-4">
          {hasCard ? (
            <>
              <p className="font-bold">
                {methodLabel(
                  paymentMethod?.methodType,
                  paymentMethod?.cardBrand,
                  paymentMethod?.cardLast4 ?? "----"
                )}
              </p>
              <p className="mt-1 text-sm text-[#6b705c]">
                Autopay is currently{" "}
                <span
                  className={
                    paymentMethod?.autopayEnabled
                      ? "font-semibold text-green-700"
                      : "font-semibold text-[#9c7a20]"
                  }
                >
                  {paymentMethod?.autopayEnabled ? "on" : "off"}
                </span>
                .
              </p>

              <div className="mt-4 flex flex-wrap gap-3">
                {paymentMethod?.autopayEnabled ? (
                  <form action={disablePortalAutopay}>
                    <button
                      type="submit"
                      className="rounded-xl border border-[#d8d3c6] bg-white px-4 py-2 text-sm font-bold text-[#6b705c] transition hover:border-[#d4af37]"
                    >
                      Turn off autopay
                    </button>
                  </form>
                ) : (
                  <form action={enablePortalAutopay}>
                    <button
                      type="submit"
                      className="rounded-xl bg-[#174734] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#226246]"
                    >
                      Turn on autopay
                    </button>
                  </form>
                )}

                <form action={startPortalAutopaySetup}>
                  <button
                    type="submit"
                    className="rounded-xl border border-[#d8d3c6] bg-white px-4 py-2 text-sm font-bold text-[#6b705c] transition hover:border-[#d4af37]"
                  >
                    Change card or bank
                  </button>
                </form>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm text-[#6b705c]">
                No card or bank account on file yet.
              </p>
              <form action={startPortalAutopaySetup} className="mt-4">
                <button
                  type="submit"
                  className="rounded-xl bg-[#174734] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#226246]"
                >
                  Add a card or bank account &amp; enable autopay
                </button>
              </form>
            </>
          )}
        </div>

          <p className="mt-3 text-xs text-[#6b705c]">
            Stripe handles your card and bank details. We never see or store them. Bank payments take a few business
            days to clear.
          </p>
        </section>

        <section id="payments" className={CARD}>
          <h2 className="text-lg font-bold">Payments and receipts</h2>
          {payments.length === 0 ? (
            <p className={EMPTY}>No payments on your account yet.</p>
          ) : (
            <ShortList
              more="Older payments"
              items={payments.map((payment) => (
                <PaymentCard key={payment.id} payment={payment} />
              ))}
            />
          )}
        </section>

        {past.length > 0 && (
          <details className={CARD}>
            <summary className="cursor-pointer text-lg font-bold">Past invoices ({past.length})</summary>
            <div className="mt-4 space-y-3">
              {past.map((invoice) => (
                <InvoiceCard key={invoice.key} invoice={invoice} />
              ))}
            </div>
          </details>
        )}
      </div>
    </PortalShell>
  );
}
