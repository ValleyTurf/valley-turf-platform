"use client";

import { useActionState, useState } from "react";
import { deleteTruckEntry, updateTruckEntry, type TruckActionResult } from "./actions";
import { SERVICE_TYPE_SUGGESTIONS, type TruckServiceEntry } from "@/lib/truckMaintenanceLogic";

const initial: TruckActionResult = { error: null };
const inputClass = "w-full rounded-lg border border-[#d8d5c8] bg-white px-3 py-2 text-sm";

function money(value: number): string {
  return value.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

function EditForm({ entry, onDone }: { entry: TruckServiceEntry; onDone: () => void }) {
  const [state, action, pending] = useActionState(
    async (previous: TruckActionResult, formData: FormData) => {
      const result = await updateTruckEntry(previous, formData);
      if (!result.error) onDone();
      return result;
    },
    initial
  );

  return (
    <form action={action} className="w-full space-y-3 rounded-xl bg-[#f5f4ef] p-3">
      <input type="hidden" name="id" value={entry.id} />
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm font-semibold">
          Date
          <input type="date" name="service_date" defaultValue={entry.service_date} required className={inputClass} />
        </label>
        <label className="text-sm font-semibold">
          What was done
          <input
            type="text"
            name="service_type"
            list={`types-${entry.id}`}
            defaultValue={entry.service_type}
            required
            className={inputClass}
          />
          <datalist id={`types-${entry.id}`}>
            {SERVICE_TYPE_SUGGESTIONS.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </label>
        <label className="text-sm font-semibold">
          Odometer (miles)
          <input type="number" name="odometer_miles" min="0" step="1" defaultValue={entry.odometer_miles ?? ""} className={inputClass} />
        </label>
        <label className="text-sm font-semibold">
          Cost ($)
          <input type="number" name="cost" min="0" step="0.01" defaultValue={entry.cost ?? ""} className={inputClass} />
        </label>
        <label className="text-sm font-semibold">
          Shop / vendor
          <input type="text" name="vendor" defaultValue={entry.vendor ?? ""} className={inputClass} />
        </label>
        <label className="text-sm font-semibold">
          Notes
          <input type="text" name="notes" defaultValue={entry.notes ?? ""} className={inputClass} />
        </label>
        <label className="text-sm font-semibold">
          Next due at (miles)
          <input type="number" name="next_due_miles" min="0" step="1" defaultValue={entry.next_due_miles ?? ""} className={inputClass} />
        </label>
        <label className="text-sm font-semibold">
          Next due on (date)
          <input type="date" name="next_due_date" defaultValue={entry.next_due_date ?? ""} className={inputClass} />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded-xl bg-[#174734] px-5 py-2 text-sm font-bold text-white disabled:opacity-60"
        >
          {pending ? "Saving..." : "Save changes"}
        </button>
        <button type="button" onClick={onDone} className="text-sm font-semibold text-[#6b705c] hover:underline">
          Cancel
        </button>
        {state.error && <p className="text-sm font-semibold text-red-700">{state.error}</p>}
      </div>
    </form>
  );
}

export default function TruckHistoryItem({ entry }: { entry: TruckServiceEntry }) {
  const [editing, setEditing] = useState(false);

  if (editing) {
    return (
      <li className="py-3">
        <EditForm entry={entry} onDone={() => setEditing(false)} />
      </li>
    );
  }

  const details = [
    entry.odometer_miles !== null ? `${entry.odometer_miles.toLocaleString("en-US")} mi` : null,
    entry.vendor,
    entry.cost !== null ? money(entry.cost) : null,
  ]
    .filter(Boolean)
    .join("  |  ");

  return (
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <p className="font-bold">
          {entry.service_date} <span className="ml-2 font-semibold">{entry.service_type}</span>
        </p>
        {details && <p className="text-sm text-[#6b705c]">{details}</p>}
        {entry.notes && <p className="break-words text-sm">{entry.notes}</p>}
      </div>
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="text-sm font-semibold text-[#174734] hover:underline"
        >
          Edit
        </button>
        <form action={deleteTruckEntry}>
          <input type="hidden" name="id" value={entry.id} />
          <button type="submit" className="text-sm font-semibold text-red-700 hover:underline">
            Delete
          </button>
        </form>
      </div>
    </li>
  );
}
