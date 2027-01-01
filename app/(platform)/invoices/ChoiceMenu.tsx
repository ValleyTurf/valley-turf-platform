"use client";

import { useRouter } from "next/navigation";

// "Dates: Last 30 Days" as a chip; picking one goes straight there.
export default function ChoiceMenu({
  label,
  value,
  on,
  options,
}: {
  label: string;
  value: string;
  on: boolean;
  options: { value: string; label: string; href: string }[];
}) {
  const router = useRouter();

  return (
    <label
      className={`inline-flex items-center rounded-full border px-3 py-1.5 text-xs font-bold ${on ? "border-[#174734] bg-[#174734] text-white" : "border-[#d8d3c6] bg-white hover:border-[#174734]"}`}
    >
      {label}:
      <select
        value={value}
        onChange={(event) => router.push(options.find((option) => option.value === event.target.value)!.href, { scroll: false })}
        className="ml-1 cursor-pointer bg-transparent font-bold outline-none [&>option]:bg-white [&>option]:text-[#174734]"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
