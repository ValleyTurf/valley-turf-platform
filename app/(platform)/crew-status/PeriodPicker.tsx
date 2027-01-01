"use client";

import { useRouter } from "next/navigation";

type Option = { value: string; label: string };

// A pay period, or a plain stretch of days.
// `extra` keeps the Payroll box open from one period to the next.
export default function PeriodPicker({ value, periods, ranges, extra }: { value: string; periods: Option[]; ranges: Option[]; extra: string }) {
  const router = useRouter();
  const options = (list: Option[]) =>
    list.map((option) => (
      <option key={option.value} value={option.value}>
        {option.label}
      </option>
    ));

  return (
    <select
      aria-label="Dates shown"
      value={value}
      onChange={(event) => router.push(`/crew-status?period=${event.target.value}${extra}`, { scroll: false })}
      className="h-9 cursor-pointer rounded-xl border border-[#d9d4c6] bg-white px-3 text-sm font-bold outline-none hover:border-[#174734] focus:border-[#d4af37]"
    >
      <optgroup label="Pay periods">{options(periods)}</optgroup>
      <optgroup label="Other dates">{options(ranges)}</optgroup>
    </select>
  );
}
