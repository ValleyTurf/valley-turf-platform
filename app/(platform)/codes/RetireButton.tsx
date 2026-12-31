"use client";

import { useState, useTransition } from "react";
import { setRetired } from "./actions";

export default function RetireButton({ id, retired }: { id: string; retired: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();

  return (
    <button
      type="button"
      disabled={busy}
      onClick={(event) => {
        // It sits in a card that opens on click.
        event.stopPropagation();
        event.preventDefault();
        start(async () => setError((await setRetired(id, !retired)).error));
      }}
      className={`text-xs font-semibold underline disabled:opacity-60 ${error ? "text-red-700" : "text-[#6b705c]"}`}
    >
      {error ?? (busy ? "One moment..." : retired ? "Bring Back" : "Retire")}
    </button>
  );
}
