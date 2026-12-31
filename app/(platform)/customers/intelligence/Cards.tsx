import type { ReactNode } from "react";

// The one card used by every section on this page: name and a line under it
// on the left, a figure on the right.
export const CARD = "min-w-0 rounded-xl border border-[#e7e2d5] transition hover:border-[#d4af37]";

export function CardRow({ rank, title, sub, value, chevron }: { rank?: number; title: ReactNode; sub: ReactNode; value: ReactNode; chevron?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-2 px-3 py-2">
      <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
        {rank !== undefined && (
          <div className="flex h-7 w-7 shrink-0 items-center sm:h-8 sm:w-8 justify-center rounded-full bg-[#f7f6f1] text-sm font-bold">{rank}</div>
        )}
        <div className="min-w-0">
          <div className="truncate font-bold">{title}</div>
          <div className="mt-1 truncate text-xs text-[#6b705c]">{sub}</div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <p className="font-bold">{value}</p>
        {chevron && (
          <svg
            viewBox="0 0 20 20"
            aria-hidden
            className="h-4 w-4 text-[#6b705c] transition group-open:rotate-180"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m5 7.5 5 5 5-5" />
          </svg>
        )}
      </div>
    </div>
  );
}

// Opens to show what's behind the figure.
export function OpenCard({ children, ...row }: { rank?: number; title: ReactNode; sub: ReactNode; value: ReactNode; children: ReactNode }) {
  return (
    <details className={`group ${CARD}`}>
      <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        <CardRow {...row} chevron />
      </summary>
      <div className="border-t border-[#e7e2d5] px-3 py-1.5 text-sm">{children}</div>
    </details>
  );
}
