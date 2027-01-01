"use client";

import { useState, useTransition } from "react";
import { CARD, CardRow, Chevron } from "@/app/components/Cards";
import type { PayoutBreakdown } from "@/lib/payoutMatches";
import { loadDeposit } from "./actions";

const money = (value: number) => value.toLocaleString("en-US", { style: "currency", currency: "USD" });

// One deposit; opening it asks Stripe which payments are in it.
export default function DepositCard({ id, day, amount, failed }: { id: string; day: string; amount: string; failed: boolean }) {
  const [inside, setInside] = useState<PayoutBreakdown | null>(null);
  const [busy, start] = useTransition();

  return (
    <details
      className={`group ${CARD}`}
      onToggle={(event) => {
        if (event.currentTarget.open && !inside && !busy) start(async () => setInside(await loadDeposit(id)));
      }}
    >
      <summary className="flex cursor-pointer list-none items-center pr-3 [&::-webkit-details-marker]:hidden">
        <div className="min-w-0 flex-1">
          <CardRow title={day} sub={failed ? <span className="font-bold text-red-700">Failed</span> : "In the bank"} value={amount} />
        </div>
        <Chevron className="group-open:rotate-180" />
      </summary>
      <div className="border-t border-[#e7e2d5] px-3 py-2 text-sm">
        {!inside && <p className="text-[#6b705c]">Asking Stripe...</p>}
        {inside?.lines.map((line, index) => (
          <div key={index} className="flex items-baseline justify-between gap-3 border-b border-[#eee9dc] py-1.5 last:border-0">
            <span className="min-w-0">{line.label.replace(/^Payment: /, "")}</span>
            <span className="shrink-0 text-right">
              <b>{money(line.amount - line.fee)}</b>
              {line.fee !== 0 && (
                <span className="block text-xs text-[#6b705c]">
                  {money(line.amount)} less {money(line.fee)} fee
                </span>
              )}
            </span>
          </div>
        ))}
        {inside && inside.lines.length === 0 && !inside.error && <p className="text-[#6b705c]">Stripe lists nothing in this one.</p>}
        {inside?.error && <p className="mt-1 text-[#6b705c]">{inside.error}</p>}
      </div>
    </details>
  );
}
