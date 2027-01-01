"use client";

// The first few of a list, with a button for the rest.
import { Children, useState, type ReactNode } from "react";
import { buttonClass } from "@/app/components/ui";

export default function ShowMore({ first, label, children }: { first: number; label: string; children: ReactNode }) {
  const [all, setAll] = useState(false);
  const items = Children.toArray(children);
  const more = items.length - first;
  return (
    <>
      {all ? items : items.slice(0, first)}
      {more > 0 && !all && (
        <div className="border-t border-[#eee9dc] py-3 text-center">
          <button type="button" onClick={() => setAll(true)} className={buttonClass("secondary", "sm")}>
            {label.replace("#", String(more))}
          </button>
        </div>
      )}
    </>
  );
}
