"use client";

// Client island for the same reason OnWayButton.tsx is one -- resending
// can genuinely fail (no contact info, no payment link, delivery error),
// and staff tapping this need to see that inline rather than a plain
// <form action> silently doing nothing.
import { useAccess } from "@/app/components/AccessProvider";
import { buttonClass } from "@/app/components/ui";
import { useState, useTransition } from "react";
import { resendCustomerInvoice } from "./actions";

export default function ResendInvoiceButton({
  jobberClientId,
  invoiceId,
  draft = false,
}: {
  jobberClientId: string;
  invoiceId: string;
  // Never sent yet, so this is the first time it goes out.
  draft?: boolean;
}) {
  const { can } = useAccess();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [resent, setResent] = useState(false);

  function handleClick() {
    setError(null);
    startTransition(async () => {
      const result = await resendCustomerInvoice(jobberClientId, invoiceId);

      if (result.error) {
        setError(result.error);
        return;
      }

      setResent(true);
    });
  }

  if (!can("invoices_charge")) return null;

  if (resent) {
    return (
      <span className="text-xs font-bold text-green-700">✓ {draft ? "Sent" : "Resent"}</span>
    );
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={handleClick}
        disabled={isPending}
        className={buttonClass(draft ? "primary" : "secondary", "sm")}
      >
        {isPending ? "Sending…" : draft ? "Send" : "Resend"}
      </button>
      {error && (
        <p className="max-w-[200px] text-[11px] font-semibold text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
