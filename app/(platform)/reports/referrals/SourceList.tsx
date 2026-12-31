"use client";

// By Source: click a source to see its customers underneath.
import { useEffect, useRef, useState } from "react";
import Link from "@/app/components/Link";

export type SourceCustomer = { id: string; name: string; referredBy: string | null };
export type Source = { value: string; label: string; customers: SourceCustomer[] };

export default function SourceList({ sources }: { sources: Source[] }) {
  const [openValue, setOpenValue] = useState<string | null>(null);
  const names = useRef<HTMLDivElement>(null);
  const open = sources.find((source) => source.value === openValue);

  // On a phone the names can land off the bottom of the screen.
  useEffect(() => {
    if (openValue) names.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [openValue]);

  return (
    <>
      <div className="mt-3 grid gap-x-8 sm:grid-cols-2">
        {sources.map((source) => {
          const isOpen = source.value === openValue;
          return (
            <button
              key={source.value}
              type="button"
              disabled={source.customers.length === 0}
              aria-expanded={isOpen}
              onClick={() => setOpenValue(isOpen ? null : source.value)}
              className={`-mx-2 flex items-center justify-between rounded-lg border-b border-[#eee9dc] px-2 py-1.5 text-left text-sm transition ${
                isOpen ? "bg-[#174734] text-white" : "enabled:hover:bg-[#f7f6f1] disabled:text-[#9c9887]"
              }`}
            >
              <span className={source.customers.length > 0 ? "font-semibold" : ""}>{source.label}</span>
              <span className="font-bold">{source.customers.length}</span>
            </button>
          );
        })}
      </div>

      {open && (
        <div ref={names} className="mt-4 scroll-my-24 border-t border-[#e7e2d5] pt-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-bold">
              {open.label} ({open.customers.length})
            </h3>
            <button type="button" onClick={() => setOpenValue(null)} className="text-xs font-bold text-[#6b705c] hover:underline">
              Close
            </button>
          </div>
          <div className="mt-2 grid max-h-96 gap-x-6 overflow-y-auto text-sm sm:grid-cols-2 min-[106rem]:grid-cols-3">
            {open.customers.map((customer) => (
              <Link
                key={customer.id}
                href={`/customers/${encodeURIComponent(customer.id)}`}
                prefetch={false}
                className="min-w-0 truncate py-1 font-semibold hover:underline"
              >
                {customer.name}
                {customer.referredBy && <span className="font-normal text-[#6b705c]"> from {customer.referredBy}</span>}
              </Link>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
