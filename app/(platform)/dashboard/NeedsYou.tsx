import { Chevron } from "@/app/components/Cards";
import Link from "@/app/components/Link";
import { buttonClass } from "@/app/components/ui";
import type { Need, NeedLine } from "@/lib/needsYouLogic";

const BOX = "min-w-0 overflow-hidden rounded-2xl border border-[#ece8dc] bg-white shadow-sm";
const TONE = { red: "bg-red-100 text-red-800", gold: "bg-[#fdf3d3] text-[#8a6a14]", plain: "bg-[#eeece4] text-[#5b5f4f]" };

const isOutside = (href: string) => /^https?:/.test(href);

export default async function NeedsYou({ needs: loading }: { needs: Promise<Need[]> }) {
  const needs = await loading;
  return (
    <section className={BOX}>
      <h2 className="flex items-baseline gap-2.5 px-4 py-3 text-[17px] font-bold">
        Needs You
        {needs.length > 0 && (
          <span className="text-[13px] font-normal text-[#6b705c]">
            {needs.length} {needs.length === 1 ? "thing" : "things"}
          </span>
        )}
      </h2>
      {needs.length === 0 && <p className="border-t border-[#eee9dc] px-4 py-8 text-center text-sm text-[#6b705c]">All caught up.</p>}
      {needs.map((need) => (
        <details key={need.key} className="group border-t border-[#eee9dc]">
          <summary className="grid cursor-pointer list-none grid-cols-[32px_minmax(0,1fr)_auto_16px] items-center gap-2.5 px-3 py-2.5 hover:bg-[#fbfaf6] sm:gap-3 sm:px-4 [&::-webkit-details-marker]:hidden">
            <span className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold ${TONE[need.tone]}`}>{need.count}</span>
            <span className="min-w-0">
              <b className="block text-[15px] leading-snug">{need.title}</b>
              <span className="line-clamp-2 text-[13px] text-[#6b705c]">{need.sub}</span>
            </span>
            {isOutside(need.href) ? (
              <a href={need.href} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "sm")}>
                {need.action}
              </a>
            ) : (
              <Link href={need.href} className={buttonClass("secondary", "sm")}>
                {need.action}
              </Link>
            )}
            <Chevron className="group-open:rotate-180" />
          </summary>
          <div className="border-t border-[#eee9dc] bg-[#f7f6f1] px-4 py-1.5 text-[13px] sm:pl-[60px]">
            {need.lines.map((line, index) => (
              <Detail key={index} line={line} />
            ))}
          </div>
        </details>
      ))}
    </section>
  );
}

function Detail({ line }: { line: NeedLine }) {
  const look = "flex items-baseline justify-between gap-3 border-b border-[#e9e4d6] py-1.5 last:border-0";
  const inside = (
    <>
      <span className="min-w-0">{line.text}</span>
      {line.value && <b className="shrink-0">{line.value}</b>}
    </>
  );
  return line.href ? (
    <Link href={line.href} className={`${look} hover:underline`}>
      {inside}
    </Link>
  ) : (
    <p className={look}>{inside}</p>
  );
}

// Holds its place while it loads, so nothing under it jumps.
export function NeedsYouWaiting() {
  return (
    <section className={BOX} aria-busy>
      <h2 className="px-4 py-3 text-[17px] font-bold">Needs You</h2>
      {[0, 1, 2].map((row) => (
        <div key={row} className="flex items-center gap-3 border-t border-[#eee9dc] px-4 py-2.5">
          <span className="h-8 w-8 animate-pulse rounded-full bg-[#eeece4]" />
          <span className="h-9 flex-1 animate-pulse rounded-lg bg-[#f2f0e8]" />
        </div>
      ))}
    </section>
  );
}
