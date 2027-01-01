"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

// "Paid With: All" beside the periods; picking one filters right away.
export default function PaidWith({ value, options }: { value: string; options: string[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const on = value !== "all";

  return (
    <label className={`inline-flex items-center rounded-full border px-3 py-1.5 text-xs font-bold ${on ? "border-[#174734] bg-[#174734] text-white" : "border-[#d8d3c6] bg-white hover:border-[#174734]"}`}>
      Paid With:
      <select
        value={value}
        onChange={(event) => {
          const next = new URLSearchParams(params);
          next.set("method", event.target.value);
          next.delete("page");
          router.push(`${pathname}?${next.toString()}`);
        }}
        className="ml-1 cursor-pointer bg-transparent font-bold outline-none [&>option]:bg-white [&>option]:text-[#174734]"
      >
        <option value="all">All</option>
        {Array.from(new Set(on ? [...options, value] : options)).map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  );
}
