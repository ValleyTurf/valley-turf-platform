"use client";

// A task about one customer that comes up on a chosen day.
import { useAccess } from "@/app/components/AccessProvider";
import { useState, useTransition, type ReactNode } from "react";
import { addTask } from "@/app/(platform)/tasks/actions";

export default function RemindMe({
  clientId,
  text,
  buttonClassName,
  buttonLabel = "Remind Me",
}: {
  clientId: string;
  text: string;
  buttonClassName?: string;
  buttonLabel?: ReactNode;
}) {
  const { can } = useAccess();
  const [open, setOpen] = useState(false);
  const [what, setWhat] = useState(text);
  const [day, setDay] = useState("");
  const [state, setState] = useState<{ ok: boolean; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();
  const field = "rounded-lg border border-[#d8d3c6] bg-white px-2 py-1.5 text-xs text-[#174734]";
  const button = "whitespace-nowrap rounded-lg border border-[#174734] px-3 py-1.5 text-xs font-bold text-[#174734] transition hover:bg-[#174734] hover:text-white disabled:opacity-60";

  if (!can("tasks")) return null;

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={buttonClassName ?? button}>
        {state?.ok ? state.text : buttonLabel}
      </button>
    );
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          const { error } = await addTask(what, day, clientId).catch(() => ({ error: "Didn't save. Try again." }));
          setState(error ? { ok: false, text: error } : { ok: true, text: "Reminder set" });
          if (!error) setOpen(false);
        });
      }}
      className="col-span-full flex flex-wrap items-center gap-2"
    >
      <input value={what} onChange={(event) => setWhat(event.target.value)} aria-label="Reminder" className={`w-48 ${field}`} />
      <input type="date" required value={day} onChange={(event) => setDay(event.target.value)} aria-label="Day" className={field} />
      <button type="submit" disabled={isPending || !what.trim()} className={button}>
        {isPending ? "Saving" : "Save"}
      </button>
      <button type="button" onClick={() => setOpen(false)} className="text-xs font-bold text-[#6b705c] hover:underline">
        Cancel
      </button>
      {state && !state.ok && <p className="w-full text-xs font-semibold text-red-700">{state.text}</p>}
    </form>
  );
}
