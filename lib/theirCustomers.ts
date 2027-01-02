// The customers on someone's own visits: every visit they've been assigned to,
// past or coming. What a login without "All customers" can look up, and who a
// crew member can text or call from My Day.
import "server-only";
import { cache } from "react";
import { getAccess } from "@/lib/access";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { selectByIds } from "@/lib/selectByIds";
import { supabaseServer } from "@/lib/supabase-server";

export const theirCustomerIds = cache(async (userId: string): Promise<Set<string>> => {
  const { data, error } = await fetchAllRows<{ jobber_visit_id: string }>((from, to) =>
    supabaseServer.from("visit_assignments").select("jobber_visit_id").eq("assigned_user_id", userId).order("jobber_visit_id").range(from, to),
  );
  if (error) return new Set();
  const { rows } = await selectByIds<{ jobber_client_id: string | null }>(
    "jobber_visits",
    "jobber_visit_id, jobber_client_id",
    "jobber_visit_id",
    data.map((row) => row.jobber_visit_id),
  );
  return new Set(rows.flatMap((row) => row.jobber_client_id ?? []));
});

// Null means everyone.
export async function customersTheyCanSee(): Promise<Set<string> | null> {
  const { user, can } = await getAccess();
  if (!user) return new Set();
  return can("customers_all") ? null : theirCustomerIds(user.id);
}

export async function isTheirCustomer(clientId: string): Promise<boolean> {
  const { user } = await getAccess();
  return user !== null && (await theirCustomerIds(user.id)).has(clientId);
}

export async function canSeeCustomer(clientId: string): Promise<boolean> {
  const { can } = await getAccess();
  return can("customers") && (can("customers_all") || (await isTheirCustomer(clientId)));
}

// Any customer with Messages, or one on their own visits from My Day.
export async function canText(clientId: string): Promise<boolean> {
  const { can } = await getAccess();
  return can("messages_send") || (can("my_day_text") && (await isTheirCustomer(clientId)));
}

export async function canCall(clientId: string): Promise<boolean> {
  const { can } = await getAccess();
  return can("messages_send") || (can("my_day_call") && (await isTheirCustomer(clientId)));
}
