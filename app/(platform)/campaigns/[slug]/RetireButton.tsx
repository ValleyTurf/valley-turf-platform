"use client";

import { useState, useTransition } from "react";
import { setRetired } from "./actions";

export default function RetireButton({
  id,
  retired,
  className = "text-xs font-semibold text-[#6b705c] underline disabled:opacity-60",
}: {
  id: string;
  retired: boolean;
  className?: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();

  return (
    <button type="button" disabled={busy} onClick={() => start(async () => setError((await setRetired(id, !retired)).error))} className={className}>
      {error ?? (busy ? "One moment..." : retired ? "Bring Back" : "Retire")}
    </button>
  );
}
