import type { ReactNode, SyntheticEvent } from "react";
import Link from "@/app/components/Link";

// The one card used on Revenue, Customer Intelligence, Marketing Analytics
// and Expenses: name and a line under it on the left, a figure (and a small
// note under that) on the right.
export const CARD = "min-w-0 rounded-xl border border-[#e7e2d5] transition hover:border-[#d4af37]";

type Row = { rank?: number; title: ReactNode; sub: ReactNode; value: ReactNode; note?: ReactNode };

export function Chevron({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      aria-hidden
      className={`h-4 w-4 shrink-0 text-[#6b705c] transition ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m5 7.5 5 5 5-5" />
    </svg>
  );
}

export function CardRow({ rank, title, sub, value, note, chevron }: Row & { chevron?: boolean }) {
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
        <div className="text-right">
          <p className="font-bold">{value}</p>
          {note && <div className="mt-1 text-xs">{note}</div>}
        </div>
        {chevron && <Chevron className="group-open:rotate-180" />}
      </div>
    </div>
  );
}

// Opens to show what's behind the figure.
export function OpenCard({
  children,
  onToggle,
  ...row
}: Row & { children: ReactNode; onToggle?: (event: SyntheticEvent<HTMLDetailsElement>) => void }) {
  return (
    <details className={`group ${CARD}`} onToggle={onToggle}>
      <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        <CardRow {...row} chevron />
      </summary>
      <div className="border-t border-[#e7e2d5] px-3 py-1.5 text-sm">{children}</div>
    </details>
  );
}

// Two or more choices at the top of a section, one of them on.
export function SectionTabs({ options }: { options: { label: string; href: string; on: boolean }[] }) {
  return (
    <div className="-my-1 flex shrink-0 gap-1.5">
      {options.map((option) => (
        <Link
          key={option.label}
          href={option.href}
          scroll={false}
          className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-bold ${option.on ? "bg-[#174734] text-white" : "bg-[#f7f6f1] text-[#6b705c]"}`}
        >
          {option.label}
        </Link>
      ))}
    </div>
  );
}

// A white box with a heading and a column of cards. `fill` lets what's inside
// stretch when the box beside it is taller.
export function Panel({
  title,
  actions,
  children,
  className = "",
  fill = false,
}: {
  title: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  fill?: boolean;
}) {
  return (
    <article className={`min-w-0 rounded-2xl bg-white p-4 shadow sm:p-5 ${fill ? "flex flex-col" : ""} ${className}`}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="min-w-0 truncate text-lg font-bold">{title}</h2>
        {actions}
      </div>
      <div className={`mt-3 space-y-2 ${fill ? "flex flex-1 flex-col" : ""}`}>{children}</div>
    </article>
  );
}

// A white box that opens and closes. Starts closed unless `open`.
export function Fold({ title, status, open = false, children }: { title: string; status?: ReactNode; open?: boolean; children: ReactNode }) {
  return (
    <details open={open} className="group min-w-0 rounded-2xl bg-white shadow">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 sm:px-5 [&::-webkit-details-marker]:hidden">
        <h2 className="text-lg font-bold">{title}</h2>
        <span className="flex shrink-0 items-center gap-2 text-sm">
          {status}
          <Chevron className="group-open:rotate-180" />
        </span>
      </summary>
      <div className="border-t border-[#e7e2d5] px-4 pb-4 sm:px-5 sm:pb-5">{children}</div>
    </details>
  );
}

// The boxes of totals across the top of a list page.
export function Tile({ label, value, note }: { label: string; value: string; note: ReactNode }) {
  return (
    <div className="min-w-0 rounded-2xl border border-[#ece8dc] bg-white px-2 py-3 text-center shadow-sm">
      <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#9c7a20]">{label}</p>
      <p className="my-0.5 text-xl font-bold sm:text-2xl">{value}</p>
      <div className="text-xs text-[#6b705c]">{note}</div>
    </div>
  );
}
