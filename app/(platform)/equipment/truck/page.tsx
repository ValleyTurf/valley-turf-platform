export const dynamic = "force-dynamic";
export const revalidate = 0;

// Truck page: one place for the company truck. Maintenance tab = service
// log entered by hand with what is coming due; Mileage tab = automatic
// business mileage log (admin only, it is a tax record).
import Link from "next/link";
import { getCurrentUser } from "@/lib/currentUser";
import MileageSection from "./MileageSection";
import { formatCurrency } from "@/lib/format";
import { toPhoenixDateString } from "@/lib/phoenixDate";
import { loadTruckServiceLog } from "@/lib/truckMaintenance";
import { currentOdometer, describeDue, dueItems } from "@/lib/truckMaintenanceLogic";
import { deleteTruckEntry } from "./actions";
import TruckForm from "./TruckForm";

const STATUS_STYLE = {
  overdue: "bg-red-100 text-red-800",
  soon: "bg-amber-100 text-amber-800",
  ok: "bg-green-100 text-green-800",
} as const;

const STATUS_LABEL = { overdue: "Overdue", soon: "Due soon", ok: "OK" } as const;

export default async function TruckPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; year?: string }>;
}) {
  const params = await searchParams;
  const user = await getCurrentUser();
  const isAdmin = user?.role === "admin";
  const tab = params.tab === "mileage" && isAdmin ? "mileage" : "maintenance";

  const today = toPhoenixDateString(new Date().toISOString()) ?? "";
  const entries = await loadTruckServiceLog();
  const odometer = currentOdometer(entries);
  const due = dueItems(entries, today);
  const yearPrefix = today.slice(0, 4);
  const spentThisYear = entries
    .filter((e) => e.service_date.startsWith(yearPrefix))
    .reduce((sum, e) => sum + (e.cost ?? 0), 0);

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.3em] text-[#9c7a20]">
              Valley Turf Revival OS
            </p>
            <h1 className="mt-2 text-3xl font-bold sm:text-4xl">Truck</h1>
          </div>
        </header>

        <nav className="flex flex-wrap gap-2">
          <Link
            href="/equipment/truck"
            className={`rounded-full px-4 py-2 text-sm font-bold ${
              tab === "maintenance" ? "bg-[#174734] text-white" : "border border-[#174734] hover:bg-white"
            }`}
          >
            Maintenance
          </Link>
          {isAdmin && (
            <Link
              href="/equipment/truck?tab=mileage"
              className={`rounded-full px-4 py-2 text-sm font-bold ${
                tab === "mileage" ? "bg-[#174734] text-white" : "border border-[#174734] hover:bg-white"
              }`}
            >
              Mileage Log
            </Link>
          )}
        </nav>

        {tab === "mileage" ? (
          <MileageSection requestedYear={params.year} />
        ) : (
          <>
            <p className="max-w-2xl text-[#6b705c]">
              Service history for the company truck. Add an entry whenever work is done or you note the
              odometer. Overdue items also show in your morning email.
            </p>

        <section className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl bg-white p-5 shadow">
            <p className="text-xs font-bold uppercase text-[#9c7a20]">Latest odometer</p>
            <p className="mt-2 text-2xl font-bold">
              {odometer !== null ? `${odometer.toLocaleString("en-US")} mi` : "Not entered"}
            </p>
          </div>
          <div className="rounded-2xl bg-white p-5 shadow">
            <p className="text-xs font-bold uppercase text-[#9c7a20]">Needs attention</p>
            <p className="mt-2 text-2xl font-bold">{due.filter((d) => d.status !== "ok").length}</p>
          </div>
          <div className="rounded-2xl bg-white p-5 shadow">
            <p className="text-xs font-bold uppercase text-[#9c7a20]">Spent on the truck {yearPrefix}</p>
            <p className="mt-2 text-2xl font-bold">{formatCurrency(spentThisYear)}</p>
            <p className="text-xs text-[#6b705c]">from entries below</p>
          </div>
        </section>

        <section className="rounded-2xl bg-white p-5 shadow">
          <h2 className="text-lg font-bold">Coming due</h2>
          {due.length === 0 ? (
            <p className="mt-3 text-sm text-[#6b705c]">
              Nothing scheduled yet. When you add an entry, fill in the repeat miles or months to track the
              next one.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-[#ece9dc]">
              {due.map((d) => (
                <li key={d.serviceType} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-bold">{d.serviceType}</p>
                    <p className="text-sm text-[#6b705c]">
                      Last done {d.lastDone}
                      {d.lastOdometer !== null ? ` at ${d.lastOdometer.toLocaleString("en-US")} mi` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <p className="text-sm">{describeDue(d)}</p>
                    <span className={`rounded-full px-3 py-1 text-xs font-bold ${STATUS_STYLE[d.status]}`}>
                      {STATUS_LABEL[d.status]}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl bg-white p-5 shadow">
          <h2 className="mb-3 text-lg font-bold">Add an entry</h2>
          <TruckForm today={today} />
        </section>

        <section className="rounded-2xl bg-white p-5 shadow">
          <h2 className="text-lg font-bold">History</h2>
          {entries.length === 0 ? (
            <p className="mt-3 text-sm text-[#6b705c]">Nothing logged yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-[#ece9dc]">
              {entries.map((e) => (
                <li key={e.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <p className="font-bold">
                      {e.service_date} <span className="ml-2 font-semibold">{e.service_type}</span>
                    </p>
                    <p className="text-sm text-[#6b705c]">
                      {[
                        e.odometer_miles !== null ? `${e.odometer_miles.toLocaleString("en-US")} mi` : null,
                        e.vendor,
                        e.cost !== null ? formatCurrency(e.cost) : null,
                      ]
                        .filter(Boolean)
                        .join("  |  ")}
                    </p>
                    {e.notes && <p className="break-words text-sm">{e.notes}</p>}
                  </div>
                  <form action={deleteTruckEntry}>
                    <input type="hidden" name="id" value={e.id} />
                    <button type="submit" className="text-sm font-semibold text-red-700 hover:underline">
                      Delete
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </section>
          </>
        )}
      </div>
    </main>
  );
}
