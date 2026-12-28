"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CHURN_REASONS } from "@/lib/deactivation";
import { changeCancelReason } from "./actions";

const CLEAR = "clear";

// Fixes a cancellation reason already logged. Picking one saves it.
export function LoggedReason({ clientId, name, reason, canClear }: { clientId: string; name: string; reason: string; canClear: boolean }) {
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const [isPending, startTransition] = useTransition();

  return (
    <span className="shrink-0 text-right">
      <select
        value={reason}
        disabled={isPending}
        aria-label={`Reason for ${name}`}
        onChange={(event) => {
          const picked = event.target.value;
          startTransition(async () => {
            const ok = await changeCancelReason(clientId, picked === CLEAR ? null : picked).then(
              () => true,
              () => false
            );
            setFailed(!ok);
            if (ok) router.refresh();
          });
        }}
        className="w-40 rounded-lg border border-[#d8d3c6] bg-white px-2 py-1 text-xs font-semibold text-[#174734] disabled:opacity-60"
      >
        {CHURN_REASONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
        {canClear && <option value={CLEAR}>Remove reason</option>}
      </select>
      {failed && <span className="mt-1 block text-xs font-semibold text-red-700">Didn&apos;t save. Try again.</span>}
    </span>
  );
}
