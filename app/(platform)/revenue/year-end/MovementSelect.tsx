"use client";

import { useState, useTransition } from "react";
import { fileMovement } from "./actions";

export default function MovementSelect({
  expenseId,
  value,
  owners,
  moneyIn,
}: {
  expenseId: string;
  value: string;
  owners: { id: string; name: string }[];
  moneyIn: boolean;
}) {
  const [picked, setPicked] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const type = moneyIn ? "owner_contribution" : "owner_draw";
  const verb = moneyIn ? "put in" : "draw";

  return (
    <div className="shrink-0">
      <select
        aria-label="What was this?"
        value={picked}
        disabled={pending}
        onChange={(event) => {
          const next = event.target.value;
          const last = picked;
          setPicked(next);
          setError(null);
          start(async () => {
            const result = await fileMovement(expenseId, next);
            if (result.error) {
              setPicked(last);
              setError(result.error);
            }
          });
        }}
        className="w-full rounded-lg border border-[#d9d4c6] bg-white px-3 py-2 text-sm font-semibold outline-none focus:border-[#d4af37] disabled:opacity-60 sm:w-56"
      >
        <option value="" disabled>
          What was this?
        </option>
        {owners.map((o) => (
          <option key={o.id} value={`${type}:${o.id}`}>
            {o.name.split(" ")[0]} {verb}
          </option>
        ))}
        {moneyIn && <option value="revenue_deposit">Customer payment</option>}
        {moneyIn && <option value="other_income">Interest or dividend</option>}
      </select>
      {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  );
}
