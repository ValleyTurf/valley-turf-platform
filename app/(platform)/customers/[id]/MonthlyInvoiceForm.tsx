"use client";

// Whether this customer gets one invoice a month made for them on the 1st
// (lib/monthlyInvoices.ts). Saves as soon as a choice is picked.
import { useAccess } from "@/app/components/AccessProvider";
import { useState, useTransition } from "react";
import type { MonthlyMode } from "@/lib/monthlyInvoiceLogic";
import { setMonthlyInvoice } from "./actions";

export default function MonthlyInvoiceForm({ clientId, mode }: { clientId: string; mode: MonthlyMode | "off" }) {
  const { can } = useAccess();
  const [pending, start] = useTransition();
  const [picked, setPicked] = useState(mode);
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);

  function pick(next: MonthlyMode | "off") {
    const before = picked;
    setPicked(next);
    setNote(null);
    start(async () => {
      const { error } = await setMonthlyInvoice(clientId, next);
      if (error) setPicked(before);
      setNote(error ? { text: error, bad: true } : { text: "Saved", bad: false });
    });
  }

  if (!can("invoices_charge")) return null;

  return (
    <div className="mt-3">
      <select
        aria-label="Monthly invoice"
        value={picked}
        disabled={pending}
        onChange={(event) => pick(event.target.value as MonthlyMode | "off")}
        className="w-full rounded-lg border border-[#d9d4c6] bg-white px-3 py-2 text-sm outline-none focus:border-[#d4af37]"
      >
        <option value="off">Off</option>
        <option value="hold">Make it on the 1st, I&apos;ll send it</option>
        <option value="send">Make it on the 1st and send it</option>
      </select>
      {note && <p className={`mt-1.5 text-xs font-semibold ${note.bad ? "text-red-700" : "text-green-700"}`}>{note.text}</p>}
    </div>
  );
}
