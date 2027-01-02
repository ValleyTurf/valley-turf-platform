// Everyone a Text a Group can go to: a phone number on file and not opted out.
import "server-only";
import { loadCustomerActivity } from "@/lib/customerStages";
import { fetchAllRows } from "@/lib/fetchAllRows";
import type { GroupPerson } from "@/lib/groupTextLogic";
import { loadNeedsReply } from "@/lib/needsReply";
import { phoenixDayOf } from "@/lib/phoenixDate";
import { planName } from "@/lib/planNames";
import { supabaseServer } from "@/lib/supabase-server";
import { allCustomers } from "@/lib/wholeTables";

export async function loadGroupPeople(): Promise<GroupPerson[]> {
  const since = new Date(Date.now() - 14 * 86_400_000).toISOString();
  const [customers, activity, waiting, optedOut, texts] = await Promise.all([
    allCustomers(),
    loadCustomerActivity(),
    loadNeedsReply(),
    fetchAllRows<{ jobber_client_id: string }>((from, to) =>
      supabaseServer.from("customers").select("jobber_client_id").eq("notifications_opted_out", true).order("jobber_client_id").range(from, to),
    ),
    fetchAllRows<{ jobber_client_id: string | null; created_at: string }>((from, to) =>
      supabaseServer
        .from("contact_history")
        .select("jobber_client_id, created_at")
        .eq("channel", "sms")
        .eq("direction", "outbound")
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
  ]);
  // Better to show nobody than someone who asked us to stop.
  if (optedOut.error) throw new Error(optedOut.error.message);

  const off = new Set(optedOut.data.map((row) => row.jobber_client_id));
  const waitingOn = new Set(waiting.map((thread) => thread.clientId));
  const texted = new Map<string, string>();
  for (const row of texts.data)
    if (row.jobber_client_id && !texted.has(row.jobber_client_id)) texted.set(row.jobber_client_id, phoenixDayOf(row.created_at));

  return customers
    .filter((customer) => customer.phone?.trim() && customer.full_name?.trim() && !off.has(customer.jobber_client_id))
    .map((customer) => {
      const mine = activity.get(customer.jobber_client_id);
      return {
        id: customer.jobber_client_id,
        name: customer.full_name!.trim(),
        city: customer.city?.trim() ?? "",
        tags: customer.tags ?? [],
        plan: planName(mine?.plans[0]),
        lastVisit: mine?.lastVisit ?? null,
        nextVisit: mine?.nextVisit ?? null,
        lastTexted: texted.get(customer.jobber_client_id) ?? null,
        waiting: waitingOn.has(customer.jobber_client_id),
        canceled: Boolean(customer.permanently_canceled_at),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
