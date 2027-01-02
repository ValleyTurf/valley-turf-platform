"use client";

// Client island for the same reason ResendInvoiceButton.tsx/
// MarkPaidButton.tsx are ones -- charging can genuinely fail (declined,
// requires 3D Secure authentication, no longer enrolled), and staff
// tapping this need to see that inline. Unlike those two, this is a
// real money-moving action, so it asks for a plain confirm() first
// (same pattern ConfirmSubmitButton.tsx uses elsewhere, just inlined
// since this button isn't a plain form submit) rather than firing a
// Stripe charge on a single accidental click.
import { useAccess } from "@/app/components/AccessProvider";
import { buttonClass } from "@/app/components/ui";
import { useState, useTransition } from "react";
import { chargeCustomerInvoiceManually } from "./actions";
import { isBankMethod, methodNoun, methodPhrase } from "@/lib/paymentMethodLabel";

export default function ChargeCardButton({
  jobberClientId,
  invoiceId,
  total,
  cardLast4,
  methodType,
}: {
  jobberClientId: string;
  invoiceId: string;
  total: number | null;
  cardLast4: string | null;
  methodType?: string | null;
}) {
  const { can } = useAccess();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [charged, setCharged] = useState(false);

  function handleClick() {
    const amount =
      total !== null
        ? total.toLocaleString("en-US", { style: "currency", currency: "USD" })
        : "this invoice's total";
    const bank = isBankMethod(methodType);
    const card = cardLast4 ? methodPhrase(methodType, cardLast4) : `the ${methodNoun(methodType)} on file`;

    if (
      !window.confirm(
        bank
          ? `Debit ${amount} from ${card} right now? Bank payments take a few business days to clear.`
          : `Charge ${amount} to ${card} right now?`
      )
    ) {
      return;
    }

    setError(null);
    startTransition(async () => {
      const result = await chargeCustomerInvoiceManually(jobberClientId, invoiceId);

      if (result.error) {
        setError(result.error);
        return;
      }

      setCharged(true);
    });
  }

  if (!can("invoices_charge")) return null;

  if (charged) {
    return <span className="text-xs font-bold text-green-700">✓ Charged</span>;
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={handleClick}
        disabled={isPending}
        className={buttonClass("primary", "sm")}
      >
        {isPending ? "Charging…" : isBankMethod(methodType) ? "Debit Bank Account" : "Charge Card on File"}
      </button>
      {error && (
        <p className="max-w-[220px] text-[11px] font-semibold text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
