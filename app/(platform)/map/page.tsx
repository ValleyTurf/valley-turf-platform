export const dynamic = "force-dynamic";
export const revalidate = 0;

import { supabaseServer } from "@/lib/supabase-server";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { customerStage } from "@/lib/customerStage";
import { loadCustomerActivity } from "@/lib/customerStages";
import { phoenixToday } from "@/lib/phoenixDate";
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
  total_completed_jobs: number | string | null;
  city: string | null;
  postal_code: string | null;
};

const TIER = { plan: "current", recent: "recent", past: "past", never: "no_service" } as const;

export default async function CustomerMapPage() {
  const [customersResult, activity, doorHangersResult] =
    await Promise.all([
      // In pages: one request stops at 1000 customers.
      fetchAllRows<CustomerRow>((from, to) =>
        supabaseServer
          .from("customers")
          .select(
            "jobber_client_id, full_name, latitude, longitude, total_completed_jobs, city, postal_code"
          )
          .not("latitude", "is", null)
          .not("longitude", "is", null)
          // Ryan (2026-10-11): permanently canceled customers (migration
          // 092) shouldn't show on the customer map.
          .is("permanently_canceled_at", null)
          .order("jobber_client_id")
          .range(from, to)
      ),
      loadCustomerActivity(),
      fetchAllRows<DoorHangerRow>((from, to) =>
        supabaseServer.from("door_hanger_drops").select("id, latitude, longitude, status, notes").order("id").range(from, to)
      ),
    ]);

  // The same sections as Customers.
  const today = phoenixToday();
  const tierOf = (row: CustomerRow) => {
    const { plans, lastVisit, nextVisit } = activity.get(row.jobber_client_id) ?? { plans: [], lastVisit: null, nextVisit: null };
    return TIER[customerStage({ plans: plans.length, lastVisit, nextVisit, paid: Number(row.total_completed_jobs ?? 0) > 0 }, today)];
  };

  const customers: MapCustomer[] = customersResult.data.map((row) => ({
    id: row.jobber_client_id,
    name: row.full_name ?? "Unnamed Customer",
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    tier: tierOf(row),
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
