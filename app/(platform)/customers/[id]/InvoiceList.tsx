// One line per invoice with its payment on it, like Invoices & Payments.
// Opens to what was on it and what can be done with it.
import { Chevron } from "@/app/components/Cards";
import { buttonClass } from "@/app/components/ui";
import type { BillingLine } from "@/lib/customerBillingLogic";
import { formatCurrencyPrecise, formatDateOnly, toNumber } from "@/lib/format";
import { shortDay } from "@/lib/shortDay";
import { isCollectedPayment } from "@/lib/visitDetailLogic";
import ChargeCardButton from "./ChargeCardButton";
import MarkPaidButton from "./MarkPaidButton";
import RefundButton from "./RefundButton";
import ResendInvoiceButton from "./ResendInvoiceButton";
import ShowMore from "./ShowMore";

type Payment = {
  jobber_payment_id: string;
  jobber_invoice_id: string;
  amount: number | string;
  payment_date: string | null;
  payment_method: string | null;
  tip_amount: number | string | null;
  transaction_status: string | null;
};

const ROW =
  "grid grid-cols-[minmax(0,1fr)_auto_1rem] items-center gap-x-3 px-4 tabular-nums @min-[46rem]:grid-cols-[minmax(0,1.9fr)_.8fr_.8fr_1.25fr_.8fr_.6fr_.9fr_1rem]";

const STATE_LOOK = {
  overdue: "bg-red-100 text-red-800",
  unpaid: "bg-amber-100 text-amber-800",
  draft: "bg-[#eeece4] text-[#6b705c]",
  other: "bg-[#eeece4] text-[#6b705c]",
  paid: "",
} as const;

export default function InvoiceList({
  clientId,
  lines,
  payments,
  items,
  costs,
  today,
  canRefund,
  autopay,
}: {
  clientId: string;
  lines: BillingLine[];
  payments: Payment[];
  // What was on each invoice sent from here, by invoice id.
  items: Map<string, { description: string; quantity: number; lineTotal: number }[]>;
  costs: Map<string, { direct_cost: number | string; overhead_allocated: number | string; estimated_profit: number | string }>;
  today: string;
  canRefund: boolean;
  // Set when autopay is on with something saved to charge.
  autopay: { cardLast4: string | null; methodType: string | null } | null;
}) {
  return (
    <section className="@container min-w-0 overflow-hidden rounded-2xl bg-white shadow">
      <h2 className="px-4 pb-3 pt-4 text-lg font-bold sm:pt-5">Invoices &amp; Payments</h2>
      {lines.length === 0 && <p className="border-t border-[#eee9dc] px-4 py-4 text-sm text-[#6b705c]">No invoices yet.</p>}
      {lines.length > 0 && (
        <div
          className={`${ROW} hidden border-t border-[#eee9dc] bg-[#f7f6f1] py-2 text-[11px] font-bold uppercase tracking-[0.05em] text-[#6b705c] @min-[46rem]:grid`}
        >
          <span>Invoice</span>
          <span>Sent</span>
          <span>Paid</span>
          <span>Paid With</span>
          <span className="text-right">Amount</span>
          <span className="text-right">Tip</span>
          <span className="text-right">Collected</span>
          <span />
        </div>
      )}
      <ShowMore first={10} label="Show # More">
        {lines.map((line) => {
          const nativeId = line.id.startsWith("native-") ? line.id.slice("native-".length) : null;
          const own = payments.filter((payment) => payment.jobber_invoice_id === line.id);
          const listed = (nativeId && items.get(nativeId)) || [];
          const cost = costs.get(line.id);
          const status =
            line.state === "paid" ? null : (
              <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-bold ${STATE_LOOK[line.state]}`}>{line.stateLabel}</span>
            );
          const paidWith = line.paidWith.join(", ");
          const refunded = line.refunds.reduce((sum, refund) => sum + refund.amount, 0);
          const payable = nativeId && line.owed > 0;

          return (
            <details key={line.id} className="group border-t border-[#eee9dc] text-sm">
              <summary className={`${ROW} cursor-pointer list-none py-2.5 hover:bg-[#fbfaf6] [&::-webkit-details-marker]:hidden`}>
                <span className="min-w-0">
                  <span className="block truncate">
                    <b>{line.number ?? "Invoice"}</b> <span className="text-[#6b705c]">{line.work}</span>
                  </span>
                  <span className="block text-xs text-[#6b705c] @min-[46rem]:hidden">
                    {line.paidOn
                      ? `Paid ${shortDay(line.paidOn, today)}${paidWith ? `, ${paidWith}` : ""}`
                      : line.sent
                        ? `Sent ${shortDay(line.sent, today)}`
                        : "Not sent"}
                  </span>
                </span>
                <span className="hidden @min-[46rem]:block">{line.sent ? shortDay(line.sent, today) : "-"}</span>
                <span className="hidden @min-[46rem]:block">{line.paidOn ? shortDay(line.paidOn, today) : (status ?? "-")}</span>
                <span className="hidden min-w-0 truncate @min-[46rem]:block">{paidWith || "-"}</span>
                <span className="hidden text-right @min-[46rem]:block">
                  {line.invoiceTotal === null ? "-" : formatCurrencyPrecise(line.invoiceTotal)}
                </span>
                <span className={`hidden text-right @min-[46rem]:block ${line.tip > 0 ? "font-bold text-green-700" : ""}`}>
                  {line.tip > 0 ? formatCurrencyPrecise(line.tip) : "-"}
                </span>
                <span className="text-right">
                  <b>
                    {line.owed > 0 ? (
                      <span className="text-red-700">{formatCurrencyPrecise(line.owed)} due</span>
                    ) : (
                      formatCurrencyPrecise(line.collected)
                    )}
                  </b>
                  {refunded > 0 && <span className="block text-xs text-red-700">{formatCurrencyPrecise(refunded)} refunded</span>}
                  {status && <span className="block @min-[46rem]:hidden">{status}</span>}
                </span>
                <Chevron className="group-open:rotate-180" />
              </summary>

              <div className="grid gap-4 border-t border-[#eee9dc] bg-[#f7f6f1] px-4 py-3 @min-[46rem]:grid-cols-[1.4fr_1fr] @min-[46rem]:gap-7">
                <div className="min-w-0">
                  <h3 className="text-xs font-bold text-[#9c7a20]">What was on it</h3>
                  {listed.map((item, i) => (
                    <Item key={i} name={`${item.description}${item.quantity !== 1 ? ` x ${item.quantity}` : ""}`} amount={item.lineTotal} />
                  ))}
                  {!listed.length && line.record?.items.map((item, i) => <Item key={i} name={item.name} amount={item.price} />)}
                  {line.record && toNumber(line.record.discount) > 0 && <Item name="Discount" amount={-toNumber(line.record.discount)} />}
                  {!listed.length && !line.record?.items.length && <p className="mt-1 text-[#6b705c]">{line.work || "No details on file."}</p>}
                  {line.record?.turf_size && <p className="mt-1 text-xs text-[#6b705c]">Turf {line.record.turf_size} sq ft</p>}
                  {line.record?.notes && <p className="mt-1 whitespace-pre-wrap text-xs text-[#6b705c]">{line.record.notes}</p>}
                  {line.due && line.owed > 0 && <p className="mt-1 text-xs text-[#6b705c]">Due {formatDateOnly(line.due)}</p>}
                  {cost && (
                    <p className="mt-2 text-xs text-[#6b705c]">
                      Cost {formatCurrencyPrecise(toNumber(cost.direct_cost) + toNumber(cost.overhead_allocated))}, profit{" "}
                      <b className={toNumber(cost.estimated_profit) >= 0 ? "text-green-700" : "text-red-700"}>
                        {formatCurrencyPrecise(toNumber(cost.estimated_profit))}
                      </b>
                    </p>
                  )}
                </div>

                <div className="min-w-0 space-y-3">
                  {nativeId && (
                    <div className="flex flex-wrap items-center gap-2">
                      <a href={`/api/invoices/${nativeId}/pdf`} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "sm")}>
                        View PDF
                      </a>
                      <ResendInvoiceButton jobberClientId={clientId} invoiceId={nativeId} />
                      {payable && autopay && (
                        <ChargeCardButton
                          jobberClientId={clientId}
                          invoiceId={nativeId}
                          total={line.invoiceTotal}
                          cardLast4={autopay.cardLast4}
                          methodType={autopay.methodType}
                        />
                      )}
                      {payable && <MarkPaidButton jobberClientId={clientId} invoiceId={nativeId} />}
                    </div>
                  )}
                  <Payments clientId={clientId} payments={own} canRefund={canRefund} today={today} />
                </div>
              </div>
            </details>
          );
        })}
      </ShowMore>
    </section>
  );
}

function Item({ name, amount }: { name: string; amount: number }) {
  return (
    <p className="mt-1 flex justify-between gap-3">
      <span className="min-w-0">{name}</span>
      <b className="shrink-0">{formatCurrencyPrecise(amount)}</b>
    </p>
  );
}

// Each payment taken on the invoice. A single ordinary one is already on
// the line, so only its Refund button shows.
function Payments({ clientId, payments, canRefund, today }: { clientId: string; payments: Payment[]; canRefund: boolean; today: string }) {
  const rows = payments.map((payment) => {
    const amount = toNumber(payment.amount);
    const stripeId = payment.jobber_payment_id.startsWith("native-payment-") ? payment.jobber_payment_id.slice("native-payment-".length) : null;
    // The old system marked the payment itself refunded; a refund from here
    // is its own negative row.
    const refunded = amount >= 0 && /refund/i.test(payment.transaction_status ?? "");
    const back = stripeId
      ? payments
          .filter((other) => other.jobber_payment_id === `native-refund-${stripeId}`)
          .reduce((sum, other) => sum + Math.abs(toNumber(other.amount)), 0)
      : 0;
    const refundable = Math.round((amount - back) * 100) / 100;
    return {
      payment,
      amount,
      refunded,
      failed: !refunded && !isCollectedPayment(payment.transaction_status),
      refundable: canRefund && stripeId !== null && amount > 0 && !refunded && refundable > 0 ? refundable : 0,
      old: !payment.jobber_invoice_id.startsWith("native-"),
    };
  });
  const plain = rows.length === 1 && !rows[0].refunded && !rows[0].failed && rows[0].amount >= 0;

  return (
    <>
      {!plain && rows.length > 0 && (
        <div>
          <h3 className="text-xs font-bold text-[#9c7a20]">Payments</h3>
          {rows.map(({ payment, amount, refunded, failed }) => (
            <p key={payment.jobber_payment_id} className="mt-1 flex justify-between gap-3">
              <span>
                {shortDay(payment.payment_date, today)}
                {amount < 0
                  ? ", refund"
                  : failed
                    ? ", did not go through"
                    : refunded
                      ? ", refunded"
                      : toNumber(payment.tip_amount) > 0
                        ? `, includes ${formatCurrencyPrecise(toNumber(payment.tip_amount))} tip`
                        : ""}
              </span>
              <b className={amount < 0 ? "text-red-700" : refunded || failed ? "text-[#6b705c] line-through" : ""}>{formatCurrencyPrecise(amount)}</b>
            </p>
          ))}
        </div>
      )}
      {rows
        .filter((row) => row.refundable > 0)
        .map((row) => (
          <RefundButton
            key={row.payment.jobber_payment_id}
            jobberClientId={clientId}
            paymentRecordId={row.payment.jobber_payment_id}
            maxAmount={row.refundable}
          />
        ))}
      {canRefund && rows.some((row) => row.old && !row.refunded && !row.failed && row.amount > 0) && (
        <p className="text-xs text-[#6b705c]">Taken in the old system, so it can&apos;t be refunded from here.</p>
      )}
    </>
  );
}
