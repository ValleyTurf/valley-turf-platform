export const dynamic = "force-dynamic";
export const revalidate = 0;

import { supabaseServer } from "@/lib/supabase-server";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { PageHeader } from "@/app/components/ui";
import { cityName, zipCode } from "@/lib/marketSummary";
import { placeOfClosest, type Place } from "@/lib/mapAreas";
import CustomerMap from "./CustomerMap";

export type MapCustomer = Place & {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  tier: "current" | "recent" | "past" | "no_service";
};

export type MapDoorHanger = Place & {
  id: string;
  latitude: number;
  longitude: number;
  status: "door_hanger" | "lead";
  notes: string | null;
};

type DoorHangerRow = Pick<MapDoorHanger, "id" | "status" | "notes"> & {
  latitude: number | string;
  longitude: number | string;
};

type CustomerRow = {
  jobber_client_id: string;
  full_name: string | null;
  latitude: number | null;
  longitude: number | null;
  last_job_at: string | null;
  total_completed_jobs: number | string | null;
  city: string | null;
  postal_code: string | null;
};

function classifyCustomer(
  customer: CustomerRow,
  recurringIds: Set<string>
): MapCustomer["tier"] {
  if (recurringIds.has(customer.jobber_client_id)) {
    return "current";
  }

  const totalCompleted = Number(customer.total_completed_jobs ?? 0);

  if (totalCompleted === 0 || !customer.last_job_at) {
    return "no_service";
  }

  const daysSinceLastJob =
    (Date.now() - new Date(customer.last_job_at).getTime()) /
    (1000 * 60 * 60 * 24);

  return daysSinceLastJob <= 365 ? "recent" : "past";
}

export default async function CustomerMapPage() {
  const [customersResult, recurringResult, doorHangersResult] =
    await Promise.all([
      // In pages: one request stops at 1000 customers.
      fetchAllRows<CustomerRow>((from, to) =>
        supabaseServer
          .from("customers")
          .select(
            "jobber_client_id, full_name, latitude, longitude, last_job_at, total_completed_jobs, city, postal_code"
          )
          .not("latitude", "is", null)
          .not("longitude", "is", null)
          // Ryan (2026-10-11): permanently canceled customers (migration
          // 092) shouldn't show on the customer map.
          .is("permanently_canceled_at", null)
          .order("jobber_client_id")
          .range(from, to)
      ),
      supabaseServer.from("recurring_customers").select("jobber_client_id"),
      fetchAllRows<DoorHangerRow>((from, to) =>
        supabaseServer.from("door_hanger_drops").select("id, latitude, longitude, status, notes").order("id").range(from, to)
      ),
    ]);

  const recurringIds = new Set(
    (recurringResult.data ?? []).map((row) => row.jobber_client_id)
  );

  const customers: MapCustomer[] = customersResult.data.map((row) => ({
    id: row.jobber_client_id,
    name: row.full_name ?? "Unnamed Customer",
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    tier: classifyCustomer(row, recurringIds),
    zip: zipCode(row.postal_code),
    city: cityName(row.city),
  }));

  const doorHangers: MapDoorHanger[] = doorHangersResult.data.map((row) => {
    const point = { latitude: Number(row.latitude), longitude: Number(row.longitude) };
    return { id: row.id, ...point, status: row.status, notes: row.notes, ...placeOfClosest(point, customers) };
  });

  return (
    <main className="min-h-screen bg-[#f5f4ef] p-4 text-[#174734] sm:p-8">
      <div className="mx-auto max-w-[1800px]">
        <PageHeader kicker="Customers" title="Customer Map" />
        <CustomerMap customers={customers} doorHangers={doorHangers} />
      </div>
    </main>
  );
}
