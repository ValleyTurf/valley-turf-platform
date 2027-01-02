// Visits with no labor or no fuel logged yet, for the morning email and the
// Dashboard.
import "server-only";
import { toNumber } from "@/lib/format";
import { parseLaborEmployeeName } from "@/lib/laborMaterialName";
import { selectByIds } from "@/lib/selectByIds";
import { supabaseServer } from "@/lib/supabase-server";

const BUSINESS_UTC_OFFSET = "-07:00";

// Same fixed floor as job-costs/page.tsx's HIDE_VISITS_BEFORE -- keep these
// two in sync; see that file's own comment for why the floor exists at all.
const HIDE_VISITS_BEFORE = "2026-08-19";

export type VisitCostingRow = {
  jobber_visit_id: string;
  jobber_client_id: string | null;
  customer_name: string | null;
  job_number: string | null;
  title: string | null;
  start_at: string | null;
};

type UsageRow = {
  jobber_visit_id: string;
  material_id: string;
  quantity_used: number | string;
};

// Same "Fuel + Labor" completeness check as job-costs/page.tsx -- see
// that file for the full reasoning. Kept in sync manually rather than
// imported since the page computes it inline against page-specific
// pagination state; if that page ever gets a proper exported helper,
// this should switch to calling it instead of re-deriving the same
// logic a second place.
export async function listUnloggedCosts(): Promise<VisitCostingRow[]> {
  const nowIso = new Date().toISOString();

  const [materialsResult, visitsResult] = await Promise.all([
    supabaseServer
      .from("materials")
      .select("id, name")
      .or(`end_date.is.null,end_date.gt.${HIDE_VISITS_BEFORE}`),
    supabaseServer
      .from("visit_costing_list")
      .select("jobber_visit_id, jobber_client_id, customer_name, job_number, title, start_at")
      .not("start_at", "is", null)
      .lte("start_at", nowIso)
      .gte("start_at", `${HIDE_VISITS_BEFORE}T00:00:00${BUSINESS_UTC_OFFSET}`),
  ]);

  const materials = (materialsResult.data ?? []) as { id: string; name: string }[];
  const rawVisits = (visitsResult.data ?? []) as VisitCostingRow[];

  if (rawVisits.length === 0) return [];

  // visit_costing_list (a view) doesn't carry job_status, so a
  // canceled/archived job's visit had no way to ever drop off this
  // section -- same gap job-costs/page.tsx already had to work around
  // (see that file's comment above its own archivedVisitIds filter).
  // Cross-referenced against jobber_visits by id rather than touching
  // the view, since job-costs/page.tsx also reads visit_costing_list and
  // shouldn't be affected by a digest-only concern.
  //
  // Also pull completed_at: Jobber archives a one-off job as soon as
  // it's completed/invoiced (normal closure, not cancellation), so
  // job_status === "archived" alone can't tell a truly-canceled visit
  // apart from a legitimately-finished one-off. A visit that already
  // has completed_at set actually happened and still needs its costs
  // logged -- only treat "archived" as exclusion-worthy when the visit
  // never completed (the real cancellation case).
  const rawVisitIds = rawVisits.map((visit) => visit.jobber_visit_id);
  // Batched (lib/selectByIds.ts): one request with every id since the
  // costing start date grew too long and failed silently.
  const { rows: statusRows } = await selectByIds<{
    jobber_visit_id: string;
    job_status: string | null;
    completed_at: string | null;
  }>("jobber_visits", "jobber_visit_id, job_status, completed_at", "jobber_visit_id", rawVisitIds);

  const archivedVisitIds = new Set(
    (
      (statusRows ?? []) as {
        jobber_visit_id: string;
        job_status: string | null;
        completed_at: string | null;
      }[]
    )
      .filter((row) => row.job_status === "archived" && !row.completed_at)
      .map((row) => row.jobber_visit_id)
  );

  const visits = rawVisits.filter((visit) => !archivedVisitIds.has(visit.jobber_visit_id));

  if (visits.length === 0) return [];

  const fuelMaterialIds = new Set(
    materials.filter((m) => m.name.trim().toLowerCase() === "fuel").map((m) => m.id)
  );
  const laborMaterialIds = new Set(
    materials.filter((m) => parseLaborEmployeeName(m.name)).map((m) => m.id)
  );

  const visitIds = visits.map((v) => v.jobber_visit_id);
  const { rows: usageRows, error: usageError } = await selectByIds<UsageRow>(
    "visit_material_usage",
    "jobber_visit_id, material_id, quantity_used",
    "jobber_visit_id",
    visitIds
  );

  // Can't tell what's logged: report nothing rather than every visit.
  if (usageError) return [];
  const hasFuelByVisit = new Set<string>();
  const hasLaborByVisit = new Set<string>();

  for (const row of usageRows) {
    if (toNumber(row.quantity_used) <= 0) continue;
    if (fuelMaterialIds.has(row.material_id)) hasFuelByVisit.add(row.jobber_visit_id);
    if (laborMaterialIds.has(row.material_id)) hasLaborByVisit.add(row.jobber_visit_id);
  }

  function isCostingDone(visitId: string): boolean {
    const fuelOk = fuelMaterialIds.size === 0 || hasFuelByVisit.has(visitId);
    const laborOk = laborMaterialIds.size === 0 || hasLaborByVisit.has(visitId);
    return fuelOk && laborOk;
  }

  return visits.filter((v) => !isCostingDone(v.jobber_visit_id));
}
