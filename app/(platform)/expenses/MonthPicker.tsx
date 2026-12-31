"use client";

import { useRouter } from "next/navigation";
import Link from "@/app/components/Link";

const ARROW =
  "flex h-9 w-9 items-center justify-center rounded-lg border border-[#d9d4c6] text-lg font-bold leading-none hover:bg-[#f7f6f1]";

export default function MonthPicker({ month, previous, next }: { month: string; previous: string; next: string }) {
  const router = useRouter();

  return (
    <div className="flex items-center gap-1.5">
      <Link href={`/expenses?month=${previous}`} scroll={false} aria-label="Month before" className={ARROW}>
        &lsaquo;
      </Link>
      <input
        key={month}
        type="month"
        aria-label="Month"
        defaultValue={month}
        onChange={(event) => {
          if (/^20\d{2}-\d{2}$/.test(event.target.value)) router.push(`/expenses?month=${event.target.value}`, { scroll: false });
        }}
        className="h-9 rounded-lg border border-[#d9d4c6] px-2 text-sm outline-none focus:border-[#d4af37]"
      />
      <Link href={`/expenses?month=${next}`} scroll={false} aria-label="Month after" className={ARROW}>
        &rsaquo;
      </Link>
    </div>
  );
}
