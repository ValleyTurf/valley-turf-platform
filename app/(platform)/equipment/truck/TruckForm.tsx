"use client";

import { useActionState } from "react";
import { addTruckEntry, type TruckActionResult } from "./actions";
import { SERVICE_TYPE_SUGGESTIONS } from "@/lib/truckMaintenanceLogic";

const initial: TruckActionResult = { error: null };
const inputClass = "w-full rounded-lg border border-[#d8d5c8] bg-white px-3 py-2 text-sm";

export default function TruckForm({ today }: { today: string }) {
  const [state, action, pending] = useActionState(addTruckEntry, initial);

  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm font-semibold">
          Date
          <input type="date" name="service_date" defaultValue={today} max={today} required className={inputClass} />
        </label>
        <label className="text-sm font-semibold">
          What was done
          <input
            type="text"
            name="service_type"
            list="truck-service-types"
            placeholder="Oil change"
            required
            className={inputClass}
          />
          <datalist id="truck-service-types">
            {SERVICE_TYPE_SUGGESTIONS.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </label>
        <label className="text-sm font-semibold">
          Odometer (miles)
          <input type="number" name="odometer_miles" min="0" step="1" className={inputClass} />
        </label>
        <label className="text-sm font-semibold">
          Cost ($)
          <input type="number" name="cost" min="0" step="0.01" className={inputClass} />
        </label>
        <label className="text-sm font-semibold">
          Shop / vendor
          <input type="text" name="vendor" className={inputClass} />
        </label>
        <label className="text-sm font-semibold">
          Notes
          <input type="text" name="notes" className={inputClass} />
        </label>
      </div>

      <div className="rounded-xl bg-[#f5f4ef] p-3">
        <p className="text-sm font-semibold">Remind me when it is due again (optional)</p>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            Every how many miles
            <input type="number" name="repeat_miles" min="0" step="100" placeholder="5000" className={inputClass} />
          </label>
          <label className="text-sm">
            Every how many months
            <input type="number" name="repeat_months" min="0" step="1" placeholder="6" className={inputClass} />
          </label>
        </div>
        <p className="mt-2 text-xs text-[#6b705c]">
          Use whichever applies, or both. Miles need an odometer reading above. For an odometer-only update,
          choose &quot;Odometer reading&quot; and leave these empty.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={pending}
          className="rounded-xl bg-[#174734] px-5 py-2 text-sm font-bold text-white disabled:opacity-60"
        >
          {pending ? "Saving..." : "Save entry"}
        </button>
        {state.error && <p className="text-sm font-semibold text-red-700">{state.error}</p>}
        {state.message && <p className="text-sm font-semibold text-[#174734]">{state.message}</p>}
      </div>
    </form>
  );
}
