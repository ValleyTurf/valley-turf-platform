// Server half of the mileage log: works out one day's drive from the visits
// finished that day and saves it. The company vehicle leaves home, drives to
// each completed visit in the order they were finished, and returns home.
// Home is the work address, so every mile counts as business miles.
// Distances are real driving distances from Google (cached in route_cache).
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { computeRouteLegs, HOME_BASE_ADDRESS, type RouteWaypoint } from "@/lib/googleRoutes";
import {
  collapseRepeatStops,
  DEFAULT_PURPOSE,
  orderByCompletion,
  phoenixDayBounds,
  roundMiles,
  routeDescription,
  type MileageVisit,
} from "@/lib/mileageLogic";

type VisitRow = {
  jobber_visit_id: string;
  jobber_client_id: string | null;
  customer_name: string | null;
  completed_at: string;
  visit_status: string | null;
};

type CustomerRow = {
  jobber_client_id: string;
  address_line_1: string | null;
  city: string | null;
  state: string | null;
  latitude: number | string | null;
  longitude: number | string | null;
};

export type GenerateResult =
  | { status: "no-visits" }
  | { status: "saved"; miles: number; stops: number; incomplete: boolean };

function waypointFor(customer: CustomerRow | undefined): RouteWaypoint | null {
  if (!customer) return null;

  const lat = customer.latitude != null ? Number(customer.latitude) : NaN;
  const lng = customer.longitude != null ? Number(customer.longitude) : NaN;
  if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };

  const address = [customer.address_line_1, customer.city, customer.state].filter(Boolean).join(", ");
  return address ? { address } : null;
}

// Works out and saves the automatic route entry for one Phoenix calendar day
// (YYYY-MM-DD). Running it again replaces that day's route entry. Extra trips
// added by hand are never touched.
export async function generateMileageForDate(date: string): Promise<GenerateResult> {
  const { startIso, endIso } = phoenixDayBounds(date);

  const { data: visitData, error: visitError } = await supabaseServer
    .from("jobber_visits")
    .select("jobber_visit_id, jobber_client_id, customer_name, completed_at, visit_status")
    .gte("completed_at", startIso)
    .lt("completed_at", endIso);

  if (visitError) throw new Error(`Could not load visits: ${visitError.message}`);

  const visitRows = ((visitData ?? []) as VisitRow[]).filter(
    (v) => v.completed_at && (v.visit_status ?? "").toUpperCase() === "COMPLETED"
  );

  if (visitRows.length === 0) {
    // Nothing was driven that day (or the visits were re-opened): drop any
    // old automatic entry so the log stays truthful.
    await supabaseServer.from("mileage_entries").delete().eq("trip_date", date).eq("kind", "route");
    return { status: "no-visits" };
  }

  const clientIds = Array.from(
    new Set(visitRows.map((v) => v.jobber_client_id).filter((id): id is string => !!id))
  );

  const { data: customerData, error: customerError } = clientIds.length
    ? await supabaseServer
        .from("customers")
        .select("jobber_client_id, address_line_1, city, state, latitude, longitude")
        .in("jobber_client_id", clientIds)
    : { data: [] as CustomerRow[], error: null };

  if (customerError) throw new Error(`Could not load customers: ${customerError.message}`);

  const customerById = new Map(
    ((customerData ?? []) as CustomerRow[]).map((c) => [c.jobber_client_id, c])
  );

  const visits: MileageVisit[] = visitRows.map((v) => ({
    visitId: v.jobber_visit_id,
    clientId: v.jobber_client_id,
    customerName: v.customer_name,
    completedAt: v.completed_at,
  }));

  const stops = collapseRepeatStops(orderByCompletion(visits));

  const home: RouteWaypoint = { address: HOME_BASE_ADDRESS };
  const points: (RouteWaypoint | null)[] = [
    home,
    ...stops.map((s) => waypointFor(s.clientId ? customerById.get(s.clientId) : undefined)),
    home,
  ];

  // One request per drive, so a single bad address only costs its own drives.
  let total = 0;
  let incomplete = false;

  for (let i = 0; i < points.length - 1; i++) {
    const from = points[i];
    const to = points[i + 1];

    if (!from || !to) {
      incomplete = true;
      continue;
    }

    const legs = await computeRouteLegs([from, to]);
    if (!legs || legs.length === 0) {
      incomplete = true;
      continue;
    }

    total += legs.reduce((sum, leg) => sum + leg.distanceMiles, 0);
  }

  const miles = roundMiles(total);

  const row = {
    trip_date: date,
    kind: "route",
    miles,
    purpose: DEFAULT_PURPOSE,
    description: routeDescription(stops.map((s) => s.customerName)),
    stops: stops.map((s) => ({ visitId: s.visitId, customer: s.customerName })),
    incomplete,
  };

  // Nothing could be measured at all (for example no Google key): do not
  // write a misleading 0-mile day. The page shows these dates as missing.
  if (miles === 0 && incomplete) {
    return { status: "saved", miles: 0, stops: stops.length, incomplete: true };
  }

  // Replace the day's route entry (the unique index allows only one).
  const { error: deleteError } = await supabaseServer
    .from("mileage_entries")
    .delete()
    .eq("trip_date", date)
    .eq("kind", "route");
  if (deleteError) throw new Error(`Could not replace the day's mileage: ${deleteError.message}`);

  const { error: insertError } = await supabaseServer.from("mileage_entries").insert(row);
  if (insertError) throw new Error(`Could not save mileage: ${insertError.message}`);

  return { status: "saved", miles, stops: stops.length, incomplete };
}

export type MileageEntry = {
  id: string;
  trip_date: string;
  kind: "route" | "extra";
  miles: number;
  purpose: string;
  description: string | null;
  incomplete: boolean;
  created_by_name: string | null;
};

export async function loadMileageEntries(year: number): Promise<MileageEntry[]> {
  const { data, error } = await supabaseServer
    .from("mileage_entries")
    .select("id, trip_date, kind, miles, purpose, description, incomplete, created_by_name")
    .gte("trip_date", `${year}-01-01`)
    .lte("trip_date", `${year}-12-31`)
    .order("trip_date", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) throw new Error(`Could not load mileage: ${error.message}`);

  return ((data ?? []) as MileageEntry[]).map((e) => ({ ...e, miles: Number(e.miles) }));
}
