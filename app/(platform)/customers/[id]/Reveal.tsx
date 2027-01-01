"use client";

// A row of buttons where each one opens its own panel underneath.
import { useState, type ReactNode } from "react";
import { buttonClass } from "@/app/components/ui";

export default function Reveal({ panels, children }: { panels: { label: string; panel: ReactNode }[]; children?: ReactNode }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      <div className="mt-3 flex flex-wrap gap-2">
        {panels.map(({ label }) => (
          <button
            key={label}
            type="button"
            aria-expanded={open === label}
            onClick={() => setOpen(open === label ? null : label)}
            className={buttonClass("secondary", "sm")}
          >
            {label}
          </button>
        ))}
        {children}
      </div>
      {panels.map(({ label, panel }) => open === label && <div key={label}>{panel}</div>)}
    </>
  );
}
