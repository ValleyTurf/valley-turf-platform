export const dynamic = "force-dynamic";
export const revalidate = 0;

// Mileage log for the company vehicle. Daily routes are added up
// automatically each night (app/api/ops/log-mileage); other business trips
// are added by hand here. Exports to CSV for the tax preparer.
import Link from "next/link";
import { loadMileageEntries } from "@/lib/mileageLog";
import { toPhoenixDateString } from "@/lib/phoenixDate";
import { deleteMileageEntry } from "./actions";
import { AddTripForm, RecalculateForm } from "./MileageForms";

function monthLabel(month: number): string {
  return new Date(Date.UTC(2026, month - 1, 1)).toLocaleString("en-US", { month: "long", timeZone: "UTC" });
}

export default async function MileagePage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string }>;
}) {
  const params = await searchParams;
  const today = toPhoenixDateString(new Date().toISOString()) ?? "";
  const currentYear = Number(today.slice(0, 4));
  const requested = Number(params.year);
  const year = Number.isInteger(requested) && requested >= 2020 && requested <= currentYear ? requested : currentYear;

  const entries = await loadMileageEntries(year);

  const total = entries.reduce((sum, e) => sum + e.miles, 0);
  const routeMiles = entries.filter((e) => e.kind === "route").reduce((sum, e) => sum + e.miles, 0);
  const extraMiles = total - routeMiles;
  const driveDays = entries.filter((e) => e.kind === "route").length;
  const incompleteDays = entries.filter((e) => e.incomplete).length;

  const byMonth = new Map<number, number>();
  for (const e of entries) {
    const month = Number(e.trip_date.slice(5, 7));
    byMonth.set(month, (byMonth.get(month) ?? 0) + e.miles);
  }
  const months = Array.from(byMonth.entries()).sort((a, b) => b[0] - a[0]);

  const years: number[] = [];
  for (let y = currentYear; y >= Math.max(2024, currentYear - 4); y--) years.push(y);

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.3em] text-[#9c7a20]">
              Valley Turf Revival OS
            </p>
            <h1 className="mt-2 text-3xl font-bold sm:text-4xl">Mileage Log</h1>
            <p className="mt-2 max-w-2xl text-[#6b705c]">
              Company vehicle only. Each night the miles are added up from home, to every visit finished
              that day, and back home, using Google driving distances. Add any other business trips below.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/equipment/truck"
              className="rounded-xl border border-[#174734] px-5 py-3 text-center text-sm font-bold transition hover:bg-white"
            >
              Truck Maintenance
            </Link>
            <Link
              href="/revenue"
              className="rounded-xl border border-[#174734] px-5 py-3 text-center text-sm font-bold transition hover:bg-white"
            >
              Back to Financials
            </Link>
          </div>
        </header>

        <div className="flex flex-wrap items-center gap-2">
          {years.map((y) => (
            <Link
              key={y}
              href={`/revenue/mileage?year=${y}`}
              className={`rounded-full px-4 py-2 text-sm font-bold ${
                y === year ? "bg-[#174734] text-white" : "border border-[#174734] hover:bg-white"
              }`}
            >
              {y}
            </Link>
          ))}
          <a
            href={`/revenue/mileage/export?year=${year}`}
            className="ml-auto rounded-xl border border-[#174734] px-5 py-2 text-sm font-bold transition hover:bg-white"
          >
            Download CSV
          </a>
        </div>

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl bg-white p-5 shadow">
            <p className="text-xs font-bold uppercase text-[#9c7a20]">Total miles {year}</p>
            <p className="mt-2 text-2xl font-bold">{total.toLocaleString("en-US", { maximumFractionDigits: 1 })}</p>
          </div>
          <div className="rounded-2xl bg-white p-5 shadow">
            <p className="text-xs font-bold uppercase text-[#9c7a20]">Customer routes</p>
            <p className="mt-2 text-2xl font-bold">{routeMiles.toLocaleString("en-US", { maximumFractionDigits: 1 })}</p>
            <p className="text-xs text-[#6b705c]">{driveDays} driving days</p>
          </div>
          <div className="rounded-2xl bg-white p-5 shadow">
            <p className="text-xs font-bold uppercase text-[#9c7a20]">Added trips</p>
            <p className="mt-2 text-2xl font-bold">{extraMiles.toLocaleString("en-US", { maximumFractionDigits: 1 })}</p>
          </div>
          <div className="rounded-2xl bg-white p-5 shadow">
            <p className="text-xs font-bold uppercase text-[#9c7a20]">Days to check</p>
            <p className="mt-2 text-2xl font-bold">{incompleteDays}</p>
            <p className="text-xs text-[#6b705c]">a drive could not be measured</p>
          </div>
        </section>

        {months.length > 0 && (
          <section className="rounded-2xl bg-white p-5 shadow">
            <h2 className="text-lg font-bold">By month</h2>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              {months.map(([month, miles]) => (
                <div key={month} className="flex justify-between rounded-lg bg-[#f5f4ef] px-3 py-2 text-sm">
                  <span>{monthLabel(month)}</span>
                  <span className="font-bold">{miles.toLocaleString("en-US", { maximumFractionDigits: 1 })} mi</span>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="rounded-2xl bg-white p-5 shadow">
          <h2 className="text-lg font-bold">Add a trip</h2>
          <p className="mb-3 text-sm text-[#6b705c]">
            Supply runs, the bank, anything else for the business that is not a customer visit.
          </p>
          <AddTripForm today={today} />
        </section>

        <section className="rounded-2xl bg-white p-5 shadow">
          <h2 className="text-lg font-bold">Fill in missed days</h2>
          <p className="mb-3 text-sm text-[#6b705c]">
            Days before this log started, or a day to redo after fixing a visit or address. Up to 45 days at
            a time. Added trips are never changed.
          </p>
          <RecalculateForm today={today} />
        </section>

        <section className="rounded-2xl bg-white p-5 shadow">
          <h2 className="text-lg font-bold">Entries</h2>
          {entries.length === 0 ? (
            <p className="mt-3 text-sm text-[#6b705c]">
              Nothing logged for {year} yet. The first day appears after the next nightly run, or use Fill in
              missed days above.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-[#ece9dc]">
              {entries.map((e) => (
                <li key={e.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <p className="font-bold">
                      {e.trip_date}{" "}
                      <span className="ml-2 rounded-full bg-[#f5f4ef] px-2 py-0.5 text-xs font-semibold text-[#6b705c]">
                        {e.kind === "route" ? "Daily route" : "Added trip"}
                      </span>
                      {e.incomplete && (
                        <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                          Some drives not measured
                        </span>
                      )}
                    </p>
                    <p className="text-sm text-[#6b705c]">{e.purpose}</p>
                    {e.description && <p className="break-words text-sm">{e.description}</p>}
                  </div>
                  <div className="flex items-center gap-4">
                    <p className="text-lg font-bold">{e.miles.toFixed(1)} mi</p>
                    <form action={deleteMileageEntry}>
                      <input type="hidden" name="id" value={e.id} />
                      <button type="submit" className="text-sm font-semibold text-red-700 hover:underline">
                        Delete
                      </button>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
