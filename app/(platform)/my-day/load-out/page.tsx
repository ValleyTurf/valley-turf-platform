export const dynamic = "force-dynamic";
export const revalidate = 0;

// Load-out list: a day's stops with the infill and OxyTurf each will
// likely need and the equipment usually used there, plus what to load
// (lib/loadOut.ts). Defaults to tomorrow; also emailed the evening before.
import Link from "@/app/components/Link";
import { buildLoadOut } from "@/lib/loadOut";
import { toPhoenixDateString } from "@/lib/phoenixDate";
import { formatQuantity } from "@/lib/loadOutLogic";
import { addDaysToDate, describeEstimate, loadOutDateLabel } from "@/lib/loadOutFormat";

export default async function LoadOutPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { date: requested } = await searchParams;
  const today = toPhoenixDateString(new Date().toISOString()) ?? new Date().toISOString().slice(0, 10);
  const date = requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) ? requested : addDaysToDate(today, 1);
  const loadOut = await buildLoadOut(date);

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-5 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-xl">
        <Link href="/my-day" className="text-sm font-semibold text-[#6b705c] hover:underline">
          &larr; My Day
        </Link>
        <h1 className="mt-2 text-2xl font-bold">Load-out</h1>

        <div className="mt-3 flex items-center justify-between gap-2">
          <Link
            href={`/my-day/load-out?date=${addDaysToDate(date, -1)}`}
            className="rounded-xl border border-[#174734] px-3 py-2 text-sm font-bold"
          >
            &larr; Prev
          </Link>
          <p className="font-bold">{loadOutDateLabel(date)}</p>
          <Link
            href={`/my-day/load-out?date=${addDaysToDate(date, 1)}`}
            className="rounded-xl border border-[#174734] px-3 py-2 text-sm font-bold"
          >
            Next &rarr;
          </Link>
        </div>

        {loadOut.stops.length === 0 ? (
          <p className="mt-5 rounded-2xl bg-white p-5 text-sm text-[#6b705c] shadow">No stops scheduled this day.</p>
        ) : (
          <>
            <section className="mt-4 rounded-2xl bg-white p-4 shadow">
              <h2 className="text-sm font-bold uppercase tracking-wide text-[#9c7a20]">
                Load for {loadOut.stops.length} stop{loadOut.stops.length === 1 ? "" : "s"}
              </h2>
              <ul className="mt-2 space-y-1.5">
                {loadOut.totals.map((total) => (
                  <li key={total.name} className="flex items-baseline justify-between gap-3">
                    <span className="font-semibold">{total.name}</span>
                    <span className="text-right">
                      <span className="text-lg font-bold">
                        {total.toLoad} {total.unit}
                      </span>
                      <span className="ml-1 text-xs text-[#6b705c]">
                        (est. {formatQuantity(Math.round(total.estimated * 10) / 10)}
                        {total.stopsWithoutEstimate > 0
                          ? `, ${total.stopsWithoutEstimate} stop${total.stopsWithoutEstimate === 1 ? "" : "s"} with no history`
                          : ""}
                        )
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
              {loadOut.equipment.length > 0 && (
                <p className="mt-3 text-sm">
                  <span className="font-semibold">Equipment:</span> {loadOut.equipment.join(", ")}
                </p>
              )}
              <p className="mt-2 text-xs text-[#6b705c]">
                Estimates come from what each customer used before (same service first), or their turf size,
                with 10% extra rounded up.
              </p>
            </section>

            <ul className="mt-4 space-y-2">
              {loadOut.stops.map((stop) => (
                <li key={stop.visitId} className="rounded-2xl bg-white p-4 shadow">
                  <p className="font-bold">
                    {stop.timeLabel ? `${stop.timeLabel} · ` : ""}
                    {stop.customerName}
                  </p>
                  <p className="text-xs text-[#6b705c]">
                    {stop.service}
                    {stop.turfSqft ? ` · ${stop.turfSqft.toLocaleString("en-US")} sq ft` : ""}
                  </p>
                  <p className="mt-1 text-sm">
                    {stop.materials.map((m) => `${m.name} ${describeEstimate(m.estimate, m.unit)}`).join(" · ")}
                  </p>
                  {stop.equipment.length > 0 && (
                    <p className="text-xs text-[#6b705c]">Usually: {stop.equipment.join(", ")}</p>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </main>
  );
}
