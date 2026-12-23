"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { buttonClass } from "@/app/components/ui";

export type CityOption = { value: string; label: string; href: string };

// City dropdown plus a button to move on to the next city in the list.
export default function CityPicker({ options, value }: { options: CityOption[]; value: string }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const index = options.findIndex((o) => o.value === value);
  const next = options[index + 1];

  const go = (href: string) => startTransition(() => router.push(href));

  return (
    <div className={`flex flex-wrap items-center gap-2 ${isPending ? "opacity-60" : ""}`}>
      <label htmlFor="gallery-city" className="text-sm font-semibold">
        City
      </label>
      <select
        id="gallery-city"
        value={value}
        disabled={isPending}
        onChange={(event) => {
          const picked = options.find((o) => o.value === event.target.value);
          if (picked) go(picked.href);
        }}
        className="min-w-56 rounded-xl border border-[#d9d4c6] bg-white px-3 py-2.5 text-sm font-semibold text-[#174734]"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {next && (
        <button type="button" disabled={isPending} onClick={() => go(next.href)} className={buttonClass("secondary")}>
          Next city
        </button>
      )}
    </div>
  );
}
