export const dynamic = "force-dynamic";
export const revalidate = 0;

import Link from "@/app/components/Link";
import { supabaseServer } from "@/lib/supabase-server";
import CustomerTypeahead from "@/app/components/CustomerTypeahead";
import { saveVisitCosts } from "../materials/actions";
import { laborRowsByName, materialsForVisit } from "@/lib/laborRateHistory";
import {
  toNumber,
  formatCurrencyPrecise as formatCurrency,
} from "@/lib/format";
import { escapeSearchValue } from "@/lib/searchUtils";
import { selectByIds } from "@/lib/selectByIds";
import { toPhoenixDateString } from "@/lib/phoenixDate";

type JobCostsPageProps = {
  searchParams: Promise<{
    q?: string;
    page?: string;
    show?: string;
  }>;
};

type Material = {
  id: string;
  name: string;
  unit_label: string;
  unit_cost: number | string;
  start_date: string | null;
  end_date: string | null;
};

type Equipment = {
  id: string;
  name: string;
  retired_date: string | null;
};

type VisitRow = {
  jobber_visit_id: string;
  jobber_client_id: string | null;
  jobber_invoice_id: string | null;
  customer_name: string | null;
  job_number: string | null;
  title: string | null;
  visit_status: string | null;
  start_at: string | null;
  end_at: string | null;
  completed_at: string | null;
  service_category: string | null;
};

type UsageRow = {
  jobber_visit_id: string;
  material_id: string;
  quantity_used: number | string;
};

type EquipmentUsageRow = {
  jobber_visit_id: string;
  equipment_id: string;
};

type VisitCost = {
  jobber_visit_id: string;
  material_cost: number | string;
};

type TimeLogRow = {
  jobber_visit_id: string;
  user_id: string;
  started_at: string;
  stopped_at: string | null;
};

type UserRow = {
  id: string;
  name: string | null;
};

const PAGE_SIZE = 15;

// Visits before this date are permanently excluded from this page —
// not just filtered out of the default "unlogged" view, but hidden
// even under "Show All Visits" too. Originally set to 2026-05-01 (a
// one-time decision not to go back that far); bumped to 2026-08-19 to
// wipe the remaining backlog through 2026-08-18 and start tracking
// clean from here forward. Bump (or remove) again any time the same
// way — it's just a fixed floor, not a rolling window, so visits from
// this date onward keep accumulating normally as they happen.
const HIDE_VISITS_BEFORE = "2026-08-19";

// Ryan, 2026-12-18: saving costs looked like it "deleted" what was
// entered and nothing ever dropped off the list. The page looked up saved
// costs for every visit since HIDE_VISITS_BEFORE in one request; once
// there were a few hundred visits, the list of ids made that request too
// long, it failed silently, and every visit looked unlogged (the save
// itself had worked). Ids now go in batches, and each batch is paged past
// the 1000-row cap (lib/selectByIds.ts).
const ROW_PAGE = 1000;

function formatDateTime(value: string | null): string {
  if (!value) {
    return "Not scheduled";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Not scheduled";
  }

  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Phoenix",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function formatDateOnly(value: string | null): string {
  if (!value) {
    return "";
  }

  const [year, month, day] = value.split("-").map(Number);

  if (!year || !month || !day) {
    return "";
  }

  const date = new Date(Date.UTC(year, month - 1, day));

  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  }).format(date);
}

function decimalHoursToHMM(decimalHours: number): string {
  if (!decimalHours) {
    return "";
  }

  const totalMinutes = Math.round(decimalHours * 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  return `${hours}:${String(minutes).padStart(2, "0")}`;
}

function buildJobCostsUrl(
  page: number,
  search: string,
  showAll: boolean
): string {
  const params = new URLSearchParams();

  if (search) {
    params.set("q", search);
  }

  if (page > 1) {
    params.set("page", String(page));
  }

  if (showAll) {
    params.set("show", "all");
  }

  const query = params.toString();

  return query ? `/job-costs?${query}` : "/job-costs";
}

const RECURRING_CATEGORIES = new Set([
  "Monthly Maintenance",
  "Quarterly Cleaning",
  "Bimonthly Cleaning",
  "Semi-Annual Cleaning",
  "Weekly Maintenance",
  "Spray Only",
]);

function statusBadge(status: string | null): {
  label: string;
  classes: string;
} {
  const normalized = (status ?? "").toUpperCase();

  if (normalized === "COMPLETED") {
    return { label: "Completed", classes: "bg-green-100 text-green-800" };
  }

  if (normalized === "LATE") {
    return { label: "Late", classes: "bg-red-100 text-red-800" };
  }

  if (normalized === "UPCOMING") {
    return { label: "Upcoming", classes: "bg-blue-100 text-blue-800" };
  }

  return { label: status || "Unknown", classes: "bg-gray-100 text-gray-700" };
}

export default async function JobCostsPage({
  searchParams,
}: JobCostsPageProps) {
  const params = await searchParams;

  const search = String(params.q ?? "").trim();
  const showAll = params.show === "all";

  const requestedPage = Number.parseInt(params.page ?? "1", 10);
  const currentPage =
    Number.isFinite(requestedPage) && requestedPage > 0 ? requestedPage : 1;

  const from = (currentPage - 1) * PAGE_SIZE;

  const nowIso = new Date().toISOString();

  // Materials/equipment fetched up front now, ahead of the visit query —
  // needed early to know which material rows count as "Fuel" and
  // "Labor" for the completeness check below. Point-in-time rows (see
  // Materials & Costs at /materials) are kept as long as they were valid
  // any time on/after HIDE_VISITS_BEFORE — a visit can never be older
  // than that now, so it's a safe fixed lower bound in place of the old
  // "earliest visit actually on this page" cutoff.
  const [materialsResult, equipmentResult] = await Promise.all([
    supabaseServer
      .from("materials")
      .select("id, name, unit_label, unit_cost, start_date, end_date")
      .or(`end_date.is.null,end_date.gt.${HIDE_VISITS_BEFORE}`)
      .order("name", { ascending: true }),
    supabaseServer
      .from("equipment")
      .select("id, name, retired_date")
      .or(`retired_date.is.null,retired_date.gt.${HIDE_VISITS_BEFORE}`)
      .order("name", { ascending: true }),
  ]);

  const materials = (materialsResult.data ?? []) as Material[];
  const equipmentList = (equipmentResult.data ?? []) as Equipment[];

  // Matched by employee name via lib/laborMaterialName.ts (not a literal
  // "Labor - {name}" string — some existing rows are saved with an em
  // dash instead of a hyphen, which silently matched nothing here before)
  // since that's the rate row job costing actually bills against —
  // users.hourly_rate is a separate, unrelated field.
  // A raise gives someone a second row, so each name has a list.
  const laborByEmployeeName = laborRowsByName(materials);
  const laborMaterialIds = new Set([...laborByEmployeeName.values()].flat().map((material) => material.id));

  const fuelMaterialIds = new Set(
    materials
      .filter((material) => material.name.trim().toLowerCase() === "fuel")
      .map((material) => material.id)
  );

  let allVisitsQuery = supabaseServer
    .from("visit_costing_list")
    .select(
      "jobber_visit_id, jobber_client_id, jobber_invoice_id, customer_name, job_number, title, visit_status, start_at, end_at, completed_at, service_category"
    )
    .not("start_at", "is", null)
    .lte("start_at", nowIso)
    .gte("start_at", `${HIDE_VISITS_BEFORE}T00:00:00-07:00`)
    .order("start_at", { ascending: false })
    .order("jobber_visit_id");

  if (search) {
    const safeSearch = escapeSearchValue(search);

    allVisitsQuery = allVisitsQuery.or(
      [
        `customer_name.ilike.%${safeSearch}%`,
        `title.ilike.%${safeSearch}%`,
      ].join(",")
    );
  }

  // Paged past the 1000-row cap (the window keeps growing).
  const rawVisits: VisitRow[] = [];
  let error: { message: string } | null = null;
  for (let from = 0; ; from += ROW_PAGE) {
    const { data: pageData, error: pageError } = await allVisitsQuery.range(from, from + ROW_PAGE - 1);
    if (pageError) {
      error = pageError;
      break;
    }
    const pageRows = (pageData ?? []) as VisitRow[];
    rawVisits.push(...pageRows);
    if (pageRows.length < ROW_PAGE) break;
  }

  // visit_costing_list (a view, not the raw jobber_visits table -- see
  // its own header comment for why) doesn't carry job_status, so a
  // canceled/archived job's visit had no way to ever drop off this page
  // the way it already does on schedule/my-day/crew-status
  // (051_add_job_status_to_visits.sql). Cross-referenced against
  // jobber_visits by id instead of touching the view, since
  // lib/dailyDigest.ts also reads visit_costing_list and shouldn't be
  // affected by a job-costs-page-only concern. Same
  // null-or-not-archived logic as those other pages -- a visit not yet
  // backfilled/synced with a job_status at all still shows.
  //
  // completedVisitIds below is the exception this page was missing
  // (Ryan, 2026-10-18): a one-off job ("Sol Fink - Initial Full
  // Cleaning", "Arterburn - Full Cleaning") gets archived in Jobber
  // within a day of being completed and invoiced -- normal for a
  // one-time job, unlike a recurring monthly one. Job Costing
  // Analytics has no archived-job filter at all, so it kept flagging
  // these as "estimated, not yet logged," while this page silently
  // dropped them the moment Jobber archived the job -- there was no
  // way to ever log them. customers/[id]/page.tsx's
  // ACTIVE_JOB_VISIT_FILTER already carries the same
  // completed_at-overrides-archived exception for exactly this reason;
  // this page just never got it.
  const rawVisitIds = rawVisits.map((visit) => visit.jobber_visit_id);
  const { rows: statusRows } = await selectByIds<{ jobber_visit_id: string; job_status: string | null }>(
    "jobber_visits",
    "jobber_visit_id, job_status",
    "jobber_visit_id",
    rawVisitIds
  );

  const archivedVisitIds = new Set(
    ((statusRows ?? []) as { jobber_visit_id: string; job_status: string | null }[])
      .filter((row) => row.job_status === "archived")
      .map((row) => row.jobber_visit_id)
  );

  const completedVisitIds = new Set(
    rawVisits
      .filter((visit) => visit.completed_at !== null)
      .map((visit) => visit.jobber_visit_id)
  );

  const allVisits = rawVisits.filter(
    (visit) =>
      !archivedVisitIds.has(visit.jobber_visit_id) ||
      completedVisitIds.has(visit.jobber_visit_id)
  );
  const allVisitIds = allVisits.map((visit) => visit.jobber_visit_id);

  // Fetched for every visit in the window (not just the current page) —
  // needed to decide, per visit, whether it's "done" before we know
  // which visits actually land on this page. Reused below to prefill
  // the current page's form fields too, so this is the only usage query
  // this render does.
  const { rows: allUsageRows, error: usageError } = await selectByIds<UsageRow>(
    "visit_material_usage",
    "jobber_visit_id, material_id, quantity_used",
    "jobber_visit_id",
    allVisitIds
  );

  // Never show visits as unlogged because the lookup failed.
  if (usageError && !error) {
    error = { message: `Couldn't load saved costs: ${usageError}` };
  }

  // "Done" specifically means Fuel + at least one Labor entry logged —
  // not just "something, anything, was saved." Quick job-cost entry on
  // My Day only ever touches Infill/OxyTurf/equipment (see
  // QUICK_ENTRY_MATERIALS in my-day/page.tsx), which used to be enough
  // on its own to drop a visit off this list before Fuel/Labor were ever
  // actually logged here. If Fuel or Labor materials aren't set up at
  // all, that half of the check is treated as trivially satisfied rather
  // than blocking every visit forever.
  const hasFuelByVisit = new Set<string>();
  const hasLaborByVisit = new Set<string>();
  for (const row of allUsageRows) {
    if (toNumber(row.quantity_used) <= 0) continue;
    if (fuelMaterialIds.has(row.material_id)) {
      hasFuelByVisit.add(row.jobber_visit_id);
    }
    if (laborMaterialIds.has(row.material_id)) {
      hasLaborByVisit.add(row.jobber_visit_id);
    }
  }

  function isCostingDone(visitId: string): boolean {
    const fuelOk = fuelMaterialIds.size === 0 || hasFuelByVisit.has(visitId);
    const laborOk = laborMaterialIds.size === 0 || hasLaborByVisit.has(visitId);
    return fuelOk && laborOk;
  }

  const filteredVisits = showAll
    ? allVisits
    : allVisits.filter((visit) => !isCostingDone(visit.jobber_visit_id));

  const totalVisits = filteredVisits.length;
  const totalPages = Math.max(1, Math.ceil(totalVisits / PAGE_SIZE));
  const visits = filteredVisits.slice(from, from + PAGE_SIZE);
  const visitIds = visits.map((visit) => visit.jobber_visit_id);

  const usageMap = new Map<string, number>();
  for (const row of allUsageRows) {
    usageMap.set(
      `${row.jobber_visit_id}:${row.material_id}`,
      toNumber(row.quantity_used)
    );
  }

  const [equipmentUsageResult, costResult, timeLogsResult, usersResult] =
    await Promise.all([
      visitIds.length > 0
        ? supabaseServer
            .from("visit_equipment_usage")
            .select("jobber_visit_id, equipment_id")
            .in("jobber_visit_id", visitIds)
        : Promise.resolve({ data: [] as EquipmentUsageRow[] }),
      visitIds.length > 0
        ? supabaseServer
            .from("visit_material_cost")
            .select("jobber_visit_id, material_cost")
            .in("jobber_visit_id", visitIds)
        : Promise.resolve({ data: [] as VisitCost[] }),
      // Job timer data (visit_time_logs) — used below to pre-fill labor
      // hours from actual clocked time instead of a blank field, for any
      // labor row that hasn't already been manually saved. Only completed
      // (stopped_at set) segments count; a still-running timer's duration
      // isn't final yet.
      visitIds.length > 0
        ? supabaseServer
            .from("visit_time_logs")
            .select("jobber_visit_id, user_id, started_at, stopped_at")
            .in("jobber_visit_id", visitIds)
            .not("stopped_at", "is", null)
        : Promise.resolve({ data: [] as TimeLogRow[] }),
      supabaseServer.from("users").select("id, name"),
    ]);

  // The Truck mileage log's miles for each day on this page, shown beside
  // Fuel as a guide. Never saved on its own (Ryan, 2026-12-24: costs that
  // filled themselves in left out crew who didn't run the timer and all
  // drive time, so he enters every visit by hand).
  const dayOfVisit = (visit: VisitRow) => toPhoenixDateString(visit.completed_at ?? visit.start_at) ?? "";
  const pageDays = [...new Set(visits.map(dayOfVisit).filter(Boolean))];
  const { data: mileageRows } =
    pageDays.length > 0
      ? await supabaseServer
          .from("mileage_entries")
          .select("trip_date, miles")
          .eq("kind", "route")
          .in("trip_date", pageDays)
      : { data: [] };
  const mileageNoteByDay = new Map<string, string>();
  for (const row of (mileageRows ?? []) as { trip_date: string; miles: number | string }[]) {
    const miles = toNumber(row.miles);
    if (miles <= 0) continue;
    const count = allVisits.filter((v) => v.completed_at && dayOfVisit(v) === row.trip_date).length;
    mileageNoteByDay.set(
      row.trip_date,
      `Truck log: ${miles} mi that day${count > 1 ? `, ${count} visits` : ""}`
    );
  }

  const equipmentUsageSet = new Set<string>();
  for (const row of (equipmentUsageResult.data ??
    []) as EquipmentUsageRow[]) {
    equipmentUsageSet.add(`${row.jobber_visit_id}:${row.equipment_id}`);
  }

  const costMap = new Map<string, number>();
  for (const row of (costResult.data ?? []) as VisitCost[]) {
    costMap.set(row.jobber_visit_id, toNumber(row.material_cost));
  }

  const userNameMap = new Map<string, string>();
  for (const row of (usersResult.data ?? []) as UserRow[]) {
    if (row.name) userNameMap.set(row.id, row.name);
  }

  // Each person once per visit, at the rate for that day.
  const materialsByVisit = new Map(
    visits.map((visit) => [
      visit.jobber_visit_id,
      materialsForVisit(materials, dayOfVisit(visit), (id) => usageMap.has(`${visit.jobber_visit_id}:${id}`)),
    ])
  );

  const timerMinutesMap = new Map<string, number>();
  for (const row of (timeLogsResult.data ?? []) as TimeLogRow[]) {
    if (!row.stopped_at) continue;

    const userName = userNameMap.get(row.user_id);
    if (!userName) continue;

    const mine = laborByEmployeeName.get(userName) ?? [];
    const materialId = mine.find((material) => materialsByVisit.get(row.jobber_visit_id)?.includes(material))?.id;
    if (!materialId) continue;

    const startedMs = new Date(row.started_at).getTime();
    const stoppedMs = new Date(row.stopped_at).getTime();

    if (
      !Number.isFinite(startedMs) ||
      !Number.isFinite(stoppedMs) ||
      stoppedMs <= startedMs
    ) {
      continue;
    }

    const key = `${row.jobber_visit_id}:${materialId}`;
    const minutes = (stoppedMs - startedMs) / 60000;

    timerMinutesMap.set(key, (timerMinutesMap.get(key) ?? 0) + minutes);
  }

  const previousPageUrl = buildJobCostsUrl(
    Math.max(1, currentPage - 1),
    search,
    showAll
  );
  const nextPageUrl = buildJobCostsUrl(
    Math.min(totalPages, currentPage + 1),
    search,
    showAll
  );
  const toggleShowUrl = buildJobCostsUrl(1, search, !showAll);

  const pageVisitIds = visitIds.join(",");
  const pageEquipmentIds = equipmentList.map((e) => e.id).join(",");

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-[1800px]">
        <header className="flex flex-col gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#9c7a20]">
              Jobs
            </p>

            <h1 className="mt-2 text-3xl font-bold sm:text-4xl">
              Log Job Costs
            </h1>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              href="/schedule"
              className="rounded-xl border border-[#174734] px-4 py-2 text-center text-sm font-bold transition hover:bg-white"
            >
              Schedule
            </Link>

            <Link
              href="/materials"
              className="rounded-xl border border-[#174734] px-4 py-2 text-center text-sm font-bold transition hover:bg-white"
            >
              Materials &amp; Costs
            </Link>

            <Link
              href="/invoices"
              className="rounded-xl border border-[#174734] px-4 py-2 text-center text-sm font-bold transition hover:bg-white"
            >
              Create Invoices
            </Link>

            <Link
              href="/job-costing-analytics"
              className="rounded-xl border border-[#174734] px-4 py-2 text-center text-sm font-bold transition hover:bg-white"
            >
              Job Costing Analytics
            </Link>

            <Link
              href={toggleShowUrl}
              className={`rounded-xl px-4 py-2 text-center text-sm font-bold transition ${
                showAll
                  ? "bg-[#174734] text-white"
                  : "border border-[#d4af37] bg-[#faf4e3] text-[#9c7a20] hover:bg-[#f5ecd3]"
              }`}
            >
              {showAll ? "Show Unlogged Only" : "Show All Visits"}
            </Link>

          </div>

        </header>

        {materials.length === 0 ? (
          <section className="mt-4 rounded-2xl bg-white p-5 shadow">
            <p className="text-sm text-[#6b705c]">
              No materials defined yet.{" "}
              <Link
                href="/materials"
                className="font-semibold text-[#9c7a20] hover:underline"
              >
                Add a material
              </Link>{" "}
              before logging usage.
            </p>
          </section>
        ) : (
          <>
            <section className="mt-5 rounded-2xl bg-white p-4 shadow">
              <form action="/job-costs" method="GET" className="flex gap-2">
                {/* navigateOnSelect=false: picking a suggested customer
                    here fills the box with their name and submits this
                    form, narrowing the visit list below -- it does NOT
                    jump to their customer page, since the whole point of
                    this page is the list of visits, not the customer
                    record. */}
                <CustomerTypeahead
                  name="q"
                  defaultValue={search}
                  placeholder="Search customer or visit title..."
                  navigateOnSelect={false}
                  className="min-w-0 flex-1"
                  inputClassName="w-full rounded-xl border border-[#d9d4c6] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
                />

                <button
                  type="submit"
                  className="rounded-xl bg-[#174734] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#226246]"
                >
                  Search
                </button>

                {search && (
                  <Link
                    href="/job-costs"
                    className="rounded-xl border border-[#d9d4c6] px-4 py-2.5 text-sm font-bold transition hover:bg-[#f7f6f1]"
                  >
                    Clear
                  </Link>
                )}
              </form>
            </section>

            {error ? (
              <section className="mt-5 rounded-2xl border border-red-200 bg-white p-5 shadow">
                <p className="font-bold text-red-700">
                  Visits could not be loaded
                </p>
                <p className="mt-1 text-sm text-red-600">{error.message}</p>
              </section>
            ) : visits.length === 0 ? (
              <section className="mt-5 rounded-2xl bg-white p-5 shadow">
                <p className="text-sm text-[#6b705c]">
                  {search
                    ? "No visits found for that search."
                    : showAll
                      ? "No visits found."
                      : "All caught up — no unlogged visits right now."}
                </p>
                {!showAll && !search && (
                  <Link
                    href={toggleShowUrl}
                    className="mt-2 inline-block text-sm font-semibold text-[#9c7a20] hover:underline"
                  >
                    Show all visits anyway →
                  </Link>
                )}
              </section>
            ) : (
              <form action={saveVisitCosts}>
                <input
                  type="hidden"
                  name="page_visit_ids"
                  value={pageVisitIds}
                />
                <input
                  type="hidden"
                  name="page_equipment_ids"
                  value={pageEquipmentIds}
                />

                <button
                  type="submit"
                  className="sticky top-3 z-10 mt-5 w-full rounded-xl bg-[#174734] px-5 py-3 text-sm font-bold text-white shadow-lg transition hover:bg-[#226246]"
                >
                  Save Usage
                </button>

                <div className="mt-4 space-y-4">
                  {visits.map((visit) => {
                    const isRecurring = visit.service_category
                      ? RECURRING_CATEGORIES.has(visit.service_category)
                      : false;
                    const badge = statusBadge(visit.visit_status);

                    return (
                      <article
                        key={visit.jobber_visit_id}
                        className="rounded-2xl bg-white p-4 shadow"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-bold">
                              {visit.customer_name || "—"}
                            </p>
                            <p className="mt-0.5 text-xs text-[#6b705c]">
                              {formatDateTime(visit.start_at)}
                              {visit.title ? ` · ${visit.title}` : ""}
                            </p>
                          </div>

                          <div className="flex shrink-0 flex-col items-end gap-1">
                            <span
                              className={`rounded-full px-2 py-1 text-[10px] font-bold ${badge.classes}`}
                            >
                              {badge.label}
                            </span>

                            {visit.service_category && (
                              <span
                                className={`rounded-full px-2 py-1 text-[10px] font-bold ${
                                  isRecurring
                                    ? "bg-[#eef4ee] text-[#174734]"
                                    : "bg-[#faf4e3] text-[#9c7a20]"
                                }`}
                              >
                                {visit.service_category}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="mt-4 grid grid-cols-2 gap-3">
                          {(materialsByVisit.get(visit.jobber_visit_id) ?? materials).map((material) => {
                            const isTime =
                              material.unit_label.toLowerCase() === "hour";
                            const usageKey = `${visit.jobber_visit_id}:${material.id}`;
                            const savedValue = usageMap.get(usageKey);
                            const timerMinutes = timerMinutesMap.get(usageKey);
                            const timerHours = timerMinutes
                              ? timerMinutes / 60
                              : 0;
                            const isTimerSuggested =
                              isTime &&
                              savedValue === undefined &&
                              timerHours > 0;
                            const rawValue =
                              savedValue !== undefined
                                ? savedValue
                                : isTime
                                  ? timerHours
                                  : 0;

                            return (
                              <label key={material.id} className="block">
                                <span className="text-xs font-bold text-[#9c7a20]">
                                  {material.name}
                                </span>
                                <span className="ml-1 text-[10px] font-normal text-[#6b705c]">
                                  {isTime
                                    ? "(h:mm)"
                                    : `(${material.unit_label}s)`}
                                </span>
                                {material.end_date && !(isTime && material.end_date >= dayOfVisit(visit)) && (
                                  <span className="ml-1 rounded bg-[#faf4e3] px-1.5 py-0.5 text-[9px] font-bold text-[#9c7a20]">
                                    ended {formatDateOnly(material.end_date)}
                                  </span>
                                )}
                                {isTimerSuggested && (
                                  <span className="ml-1 rounded bg-[#eef4ee] px-1.5 py-0.5 text-[9px] font-bold text-[#174734]">
                                    ⏱ from timer
                                  </span>
                                )}
                                {fuelMaterialIds.has(material.id) &&
                                  savedValue === undefined &&
                                  mileageNoteByDay.has(dayOfVisit(visit)) && (
                                    <span className="mt-0.5 block text-[10px] font-normal text-[#6b705c]">
                                      {mileageNoteByDay.get(dayOfVisit(visit))}
                                    </span>
                                  )}
                                <input
                                  type={isTime ? "text" : "number"}
                                  inputMode={isTime ? "text" : "decimal"}
                                  step={isTime ? undefined : "0.01"}
                                  min={isTime ? undefined : "0"}
                                  pattern={
                                    isTime
                                      ? "[0-9]{1,2}:[0-5][0-9]"
                                      : undefined
                                  }
                                  name={`usage[${visit.jobber_visit_id}][${material.id}]`}
                                  defaultValue={
                                    isTime
                                      ? decimalHoursToHMM(rawValue)
                                      : rawValue || ""
                                  }
                                  placeholder={isTime ? "1:30" : "0"}
                                  className="mt-1 w-full rounded-lg border border-[#d9d4c6] px-3 py-2.5 text-base outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
                                />
                              </label>
                            );
                          })}
                        </div>

                        {equipmentList.length > 0 && (
                          <div className="mt-4 flex flex-wrap gap-3 border-t border-[#f0eee6] pt-3">
                            {equipmentList.map((item) => {
                              const checked = equipmentUsageSet.has(
                                `${visit.jobber_visit_id}:${item.id}`
                              );

                              return (
                                <label
                                  key={item.id}
                                  className="flex items-center gap-2 rounded-lg bg-[#f7f6f1] px-3 py-2"
                                >
                                  <input
                                    type="checkbox"
                                    name={`equipment[${visit.jobber_visit_id}][${item.id}]`}
                                    value="1"
                                    defaultChecked={checked}
                                    className="h-5 w-5 rounded border-[#d9d4c6] text-[#174734] focus:ring-[#d4af37]"
                                  />
                                  <span className="text-sm font-semibold">
                                    {item.name}
                                  </span>
                                  {item.retired_date && (
                                    <span className="rounded bg-[#faf4e3] px-1.5 py-0.5 text-[9px] font-bold text-[#9c7a20]">
                                      retired {formatDateOnly(item.retired_date)}
                                    </span>
                                  )}
                                </label>
                              );
                            })}
                          </div>
                        )}

                        <div className="mt-3 flex items-center justify-between border-t border-[#f0eee6] pt-3 text-sm">
                          <span className="text-[#6b705c]">Direct cost</span>
                          <span className="font-bold">
                            {formatCurrency(
                              costMap.get(visit.jobber_visit_id) ?? 0
                            )}
                          </span>
                        </div>
                      </article>
                    );
                  })}
                </div>

                <button
                  type="submit"
                  className="mt-5 w-full rounded-xl bg-[#174734] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#226246]"
                >
                  Save Usage
                </button>
              </form>
            )}

            {totalVisits > 0 && (
              <nav className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow">
                {currentPage > 1 ? (
                  <Link
                    href={previousPageUrl}
                    className="rounded-xl border border-[#d9d4c6] px-4 py-2 text-sm font-bold transition hover:bg-[#f7f6f1]"
                  >
                    ← Prev
                  </Link>
                ) : (
                  <span className="cursor-not-allowed rounded-xl border border-[#e6e2d8] px-4 py-2 text-sm font-bold text-[#aaa99f]">
                    ← Prev
                  </span>
                )}

                <p className="text-sm font-semibold">
                  Page {Math.min(currentPage, totalPages)} of {totalPages}
                </p>

                {currentPage < totalPages ? (
                  <Link
                    href={nextPageUrl}
                    className="rounded-xl bg-[#174734] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#226246]"
                  >
                    Next →
                  </Link>
                ) : (
                  <span className="cursor-not-allowed rounded-xl bg-[#d5d5cf] px-4 py-2 text-sm font-bold text-white">
                    Next →
                  </span>
                )}
              </nav>
            )}
          </>
        )}
      </div>
    </main>
  );
}
