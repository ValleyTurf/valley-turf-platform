"use client";

// "Email autopay link" in the customer page's Autopay box. A staff
// decision to reach out, so it works for customers who are opted out of
// automated messages too.
import { useState, useTransition } from "react";
import { emailAutopayLinkToCustomer } from "./actions";

export default function EmailAutopayLinkButton({ jobberClientId }: { jobberClientId: string }) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  function handleClick() {
    if (!window.confirm("Email this customer their autopay setup link now?")) return;

    setError(null);
    setSentTo(null);

    startTransition(async () => {
      const result = await emailAutopayLinkToCustomer(jobberClientId);

      if (result.error) {
        setError(result.error);
        return;
      }

      setSentTo(result.email ?? "their email");
    });
  }

  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={handleClick}
        disabled={isPending}
        className="rounded-lg bg-[#174734] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#226246] disabled:opacity-60"
      >
        {isPending ? "Sending..." : "Email autopay link"}
      </button>
      {sentTo && <p className="mt-2 text-xs font-semibold text-green-700">Sent to {sentTo}.</p>}
      {error && <p className="mt-2 text-xs font-semibold text-red-700">{error}</p>}
    </div>
  );
}
