"use client";

// The service a job is for, from one list, so jobs all get the same names.
// Anything that isn't on it goes under Something Else, typed in.
import { useState } from "react";
import { ONE_TIME_SERVICES, PLAN_SERVICES, SERVICES } from "@/lib/serviceTitles";

const OTHER = "other";
const FIELD =
  "mt-1 w-full rounded-lg border border-[#d9d4c6] bg-white px-3 py-2 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20";

export default function ServicePick({
  id,
  start = "",
  note,
  onPick,
}: {
  id: string;
  start?: string;
  note?: string;
  onPick?: (service: string) => void;
}) {
  const [picked, setPicked] = useState(!start || SERVICES.includes(start) ? start : OTHER);
  return (
    <div>
      <label htmlFor={id} className="text-xs font-bold text-[#9c7a20]">
        Service
      </label>
      <select
        id={id}
        // What's typed below is the title when it isn't on the list.
        name={picked === OTHER ? undefined : "title"}
        required
        value={picked}
        onChange={(event) => {
          setPicked(event.target.value);
          if (event.target.value !== OTHER) onPick?.(event.target.value);
        }}
        className={FIELD}
      >
        <option value="" disabled>
          Pick a service
        </option>
        <optgroup label="One Time">
          {ONE_TIME_SERVICES.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </optgroup>
        <optgroup label="Plans">
          {PLAN_SERVICES.map(([name]) => (
            <option key={name}>{name}</option>
          ))}
        </optgroup>
        <option value={OTHER}>Something Else</option>
      </select>
      {picked === OTHER && (
        <input
          name="title"
          type="text"
          required
          aria-label="Name of the service"
          defaultValue={SERVICES.includes(start) ? "" : start}
          placeholder="Name of the service, without the customer's name"
          className={FIELD}
        />
      )}
      {note && <p className="mt-1 text-xs text-[#6b705c]">{note}</p>}
    </div>
  );
}
