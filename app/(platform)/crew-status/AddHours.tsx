"use client";

import { useState } from "react";
import { PlusIcon } from "@/app/components/icons";
import { buttonClass } from "@/app/components/ui";
import { addManualShift } from "../timecards/actions";
import ShiftForm from "./ShiftForm";

export default function AddHours({ people, today }: { people: { id: string; name: string }[]; today: string }) {
  const [open, setOpen] = useState(false);
  const [userId, setUserId] = useState(people[0]?.id ?? "");

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={buttonClass("secondary")}>
        <PlusIcon size={16} /> Add Hours
      </button>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Add hours"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={(event) => event.target === event.currentTarget && setOpen(false)}
        >
          <div className="w-full max-w-xl space-y-3 rounded-2xl bg-white p-5 shadow-xl">
            <h2 className="text-lg font-bold">Add Hours</h2>
            <select
              aria-label="Person"
              value={userId}
              onChange={(event) => setUserId(event.target.value)}
              className="w-full rounded-lg border border-[#d9d4c6] bg-white px-2 py-2 text-sm outline-none focus:border-[#d4af37]"
            >
              {people.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </select>
            <ShiftForm
              start={{ date: today, clockInTime: "", clockOutTime: null, notes: null }}
              onSave={(times) => addManualShift({ userId, ...times })}
              onDone={() => setOpen(false)}
            />
          </div>
        </div>
      )}
    </>
  );
}
