"use client";

import { useActionState } from "react";
import { addExtraTrip, recalculateMileage, type MileageActionResult } from "./mileageActions";

const initial: MileageActionResult = { error: null };

const inputClass = "w-full rounded-lg border border-[#d8d5c8] bg-white px-3 py-2 text-sm";
const buttonClass =
  "rounded-xl bg-[#174734] px-5 py-2 text-sm font-bold text-white disabled:opacity-60";

function Status({ state }: { state: MileageActionResult }) {
  if (state.error) return <p className="text-sm font-semibold text-red-700">{state.error}</p>;
  if (state.message) return <p className="text-sm font-semibold text-[#174734]">{state.message}</p>;
  return null;
}

export function AddTripForm({ today }: { today: string }) {
  const [state, action, pending] = useActionState(addExtraTrip, initial);

  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-4">
        <label className="text-sm font-semibold">
          Date
          <input type="date" name="trip_date" defaultValue={today} max={today} required className={inputClass} />
        </label>
        <label className="text-sm font-semibold">
          Miles
          <input type="number" name="miles" step="0.1" min="0.1" required className={inputClass} />
        </label>
        <label className="text-sm font-semibold sm:col-span-2">
          Business purpose
          <input type="text" name="purpose" placeholder="Supply run" className={inputClass} />
        </label>
      </div>
      <label className="block text-sm font-semibold">
        Where to and from (optional)
        <input type="text" name="description" placeholder="Home > Turf supply store > Home" className={inputClass} />
      </label>
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Adding..." : "Add trip"}
        </button>
        <Status state={state} />
      </div>
    </form>
  );
}

export function RecalculateForm({ today }: { today: string }) {
  const [state, action, pending] = useActionState(recalculateMileage, initial);

  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm font-semibold">
          From
          <input type="date" name="from" defaultValue={today} max={today} required className={inputClass} />
        </label>
        <label className="text-sm font-semibold">
          To (leave the same for one day)
          <input type="date" name="to" defaultValue={today} max={today} className={inputClass} />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? "Calculating..." : "Calculate from completed visits"}
        </button>
        <Status state={state} />
      </div>
    </form>
  );
}
