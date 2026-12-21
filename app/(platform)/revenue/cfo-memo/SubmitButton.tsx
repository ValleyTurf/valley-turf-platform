"use client";

import { useFormStatus } from "react-dom";

export default function SubmitButton({
  label,
  pendingLabel,
  variant = "solid",
}: {
  label: string;
  pendingLabel: string;
  variant?: "solid" | "outline";
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={
        variant === "solid"
          ? "rounded-xl bg-[#174734] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#226246] disabled:opacity-60"
          : "rounded-xl border border-[#174734] px-4 py-2 text-sm font-bold transition hover:bg-[#f7f6f1] disabled:opacity-60"
      }
    >
      {pending ? pendingLabel : label}
    </button>
  );
}
