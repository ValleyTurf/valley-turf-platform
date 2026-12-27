// Daily load-out list (Ryan, 2026-12-07): a day's stops with the infill
// and OxyTurf each will likely need and the equipment usually used there,
// plus totals for loading the truck. Estimates are in lib/loadOutLogic.ts.
// Shown on My Day > Load-out and emailed the evening before
// (app/api/ops/send-load-out).
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { serviceLabelFromTitle } from "@/lib/visitInvoiceLines";
import {
  amountToLoad,
  estimateMaterial,
  ratePerSqft,
  usualEquipment,
  type MaterialEstimate,
} from "@/lib/loadOutLogic";
import { ANY_TIME, hasSetTime } from "@/lib/visitTime";

// Same curated materials as the My Day job-cost entry.
const LOAD_OUT_MATERIALS = ["Infill", "OxyTurf"];
const HISTORY_DAYS = 365;

export type LoadOutStop = {
  visitId: string;
  customerName: string;
  timeLabel: string;
  service: string;
  turfSqft: number | null;
  materials: Array<{ name: string; unit: string; estimate: MaterialEstimate }>;
  equipment: string[];
};

export type LoadOut = {
  date: string;
  stops: LoadOutStop[];
  totals: Array<{ name: string; unit: string; estimated: number; toLoad: number; stopsWithoutEstimate: number }>;
  equipment: string[];
};

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function timeLabel(iso: string | null): string {
  if (!iso) return "";
  if (!hasSetTime(iso)) return ANY_TIME;
  return new Intl.DateTimeFormat("en-US", { timeZone: "America/Phoenix", hour: "numeric", minute: "2-digit" }).format(
    new Date(iso)
  );
}

export async function buildLoadOut(date: string): Promise<LoadOut> {
  const { data: visitRows } = await supabaseServer
    .from("jobber_visits")
    .select("jobber_visit_id, jobber_client_id, customer_name, title, start_at")
    .or("job_status.is.null,job_status.neq.archived")
    .is("completed_at", null)
    .gte("start_at", `${date}T00:00:00-07:00`)
    .lte("start_at", `${date}T23:59:59-07:00`)
    .order("start_at", { ascending: true });

  const visits = visitRows ?? [];
  const clientIds = Array.from(new Set(visits.map((v) => v.jobber_client_id as string | null).filter(Boolean))) as string[];

  // Every row for each material, old ones included: a material's price
  // change starts a new row (Materials & Costs), and past usage points at
  // whichever row was current then. Grouped by name.
  const { data: materialRows } = await supabaseServer
    .from("materials")
    .select("id, name, unit_label, end_date")
    .in("name", LOAD_OUT_MATERIALS);
  const nameByMaterialId = new Map<string, string>();
  const unitByName = new Map<string, string>();
  for (const row of materialRows ?? []) {
    nameByMaterialId.set(row.id as string, row.name as string);
    if (!unitByName.has(row.name as string) || row.end_date == null) {
      unitByName.set(row.name as string, ((row.unit_label as string | null) ?? "unit").trim() || "unit");
    }
  }
  const materials = LOAD_OUT_MATERIALS.filter((name) => unitByName.has(name)).map((name) => ({
    id: name,
    name,
    unit: unitByName.get(name) as string,
  }));
  const materialIds = Array.from(nameByMaterialId.keys());

  const since = new Date(Date.now() - HISTORY_DAYS * 86_400_000).toISOString();

  // These customers' past visits (newest first) and what was used on them.
  const pastVisits: Array<{ jobber_visit_id: string; jobber_client_id: string; title: string | null }> = [];
  for (const ids of chunk(clientIds, 150)) {
    const { data } = await fetchAllRows<(typeof pastVisits)[number]>((from, to) =>
      supabaseServer
        .from("jobber_visits")
        .select("jobber_visit_id, jobber_client_id, title")
        .in("jobber_client_id", ids)
        .not("completed_at", "is", null)
        .gte("start_at", since)
        .order("start_at", { ascending: false })
        .order("jobber_visit_id")
        .range(from, to)
    );
    pastVisits.push(...data);
  }

  const usage = new Map<string, Map<string, number>>(); // visit -> material -> qty
  const equipmentByVisit = new Map<string, string[]>();
  const pastIds = pastVisits.map((v) => v.jobber_visit_id);

  for (const ids of chunk(pastIds, 200)) {
    const [materialUsage, equipmentUsage] = await Promise.all([
      materialIds.length
        ? supabaseServer
            .from("visit_material_usage")
            .select("jobber_visit_id, material_id, quantity_used")
            .in("jobber_visit_id", ids)
            .in("material_id", materialIds)
        : Promise.resolve({ data: [] as { jobber_visit_id: string; material_id: string; quantity_used: number }[] }),
      supabaseServer.from("visit_equipment_usage").select("jobber_visit_id, equipment_id").in("jobber_visit_id", ids),
    ]);

    for (const row of materialUsage.data ?? []) {
      const name = nameByMaterialId.get(row.material_id as string);
      if (!name) continue;
      const byMaterial = usage.get(row.jobber_visit_id as string) ?? new Map<string, number>();
      byMaterial.set(name, (byMaterial.get(name) ?? 0) + Number(row.quantity_used ?? 0));
      usage.set(row.jobber_visit_id as string, byMaterial);
    }

    const equipmentIds = Array.from(new Set((equipmentUsage.data ?? []).map((r) => r.equipment_id as string)));
    const { data: equipmentNames } = equipmentIds.length
      ? await supabaseServer.from("equipment").select("id, name").in("id", equipmentIds)
      : { data: [] as { id: string; name: string }[] };
    const nameById = new Map((equipmentNames ?? []).map((e) => [e.id as string, e.name as string]));

    for (const row of equipmentUsage.data ?? []) {
      const name = nameById.get(row.equipment_id as string);
      if (!name) continue;
      const list = equipmentByVisit.get(row.jobber_visit_id as string) ?? [];
      list.push(name);
      equipmentByVisit.set(row.jobber_visit_id as string, list);
    }
  }

  // Turf sizes: today's customers, plus the customers in the history for
  // the company-wide per-square-foot rate.
  const { data: sizeRows } = clientIds.length
    ? await supabaseServer.from("customers").select("jobber_client_id, turf_size_sqft").in("jobber_client_id", clientIds)
    : { data: [] as { jobber_client_id: string; turf_size_sqft: number | null }[] };
  const sqftByClient = new Map(
    (sizeRows ?? [])
      .map((r) => [r.jobber_client_id as string, Number(r.turf_size_sqft)] as const)
      .filter(([, sqft]) => Number.isFinite(sqft) && sqft > 0)
  );

  const rateByMaterial = new Map<string, number | null>();
  for (const material of materials) {
    const samples = pastVisits
      .map((visit) => ({
        quantity: usage.get(visit.jobber_visit_id)?.get(material.id) ?? 0,
        sqft: sqftByClient.get(visit.jobber_client_id) ?? 0,
      }));
    rateByMaterial.set(material.id, ratePerSqft(samples));
  }

  const stops: LoadOutStop[] = visits.map((visit) => {
    const clientId = (visit.jobber_client_id as string | null) ?? "";
    const service = serviceLabelFromTitle((visit.title as string | null) ?? null);
    const history = pastVisits.filter((past) => past.jobber_client_id === clientId);
    const sameService = history.filter((past) => serviceLabelFromTitle(past.title) === service);

    return {
      visitId: visit.jobber_visit_id as string,
      customerName: (visit.customer_name as string | null) ?? "Customer",
      timeLabel: timeLabel((visit.start_at as string | null) ?? null),
      service,
      turfSqft: sqftByClient.get(clientId) ?? null,
      materials: materials.map((material) => ({
        name: material.name,
        unit: material.unit,
        estimate: estimateMaterial({
          sameServiceAmounts: sameService.map((past) => usage.get(past.jobber_visit_id)?.get(material.id) ?? 0),
          customerAmounts: history.map((past) => usage.get(past.jobber_visit_id)?.get(material.id) ?? 0),
          turfSqft: sqftByClient.get(clientId) ?? null,
          ratePerSqft: rateByMaterial.get(material.id) ?? null,
        }),
      })),
      equipment: usualEquipment(history.map((past) => equipmentByVisit.get(past.jobber_visit_id) ?? [])),
    };
  });

  const totals = materials.map((material) => {
    const estimates = stops.map((stop) => stop.materials.find((m) => m.name === material.name)?.estimate);
    const estimated = estimates.reduce((sum, e) => sum + (e?.quantity ?? 0), 0);
    return {
      name: material.name,
      unit: material.unit,
      estimated,
      toLoad: amountToLoad(estimated),
      stopsWithoutEstimate: estimates.filter((e) => !e || e.basis === "none").length,
    };
  });

  const equipment = Array.from(new Set(stops.flatMap((stop) => stop.equipment))).sort();

  return { date, stops, totals, equipment };
}
