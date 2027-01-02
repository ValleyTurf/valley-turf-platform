// Everyone a Text a Group can go to: a phone number on file, not opted out, and
// not marked Do Not Contact.
import "server-only";
import { loadCustomerActivity } from "@/lib/customerStages";
import { fetchAllRows } from "@/lib/fetchAllRows";
import type { GroupPerson } from "@/lib/groupTextLogic";
import { churnReasonLabel } from "@/lib/deactivation";
import { normalizeReactivationStatus } from "@/lib/reactivation";
import { loadNeedsReply } from "@/lib/needsReply";
import { phoenixDayOf } from "@/lib/phoenixDate";
import { planName } from "@/lib/planNames";
import { supabaseServer } from "@/lib/supabase-server";
import { allCustomers } from "@/lib/wholeTables";

// Outreach that ended for good.
const DONE = new Set<string>(["not_interested", "dog_passed_away", "removed"]);

// Who never gets a group text, and why anyone else was marked as done with us.
export async function loadNoTexts(): Promise<{ never: Set<string>; reasons: Map<string, string> }> {
  const [optedOut, marked] = await Promise.all([
    fetchAllRows<{ jobber_client_id: string }>((from, to) =>
      supabaseServer.from("customers").select("jobber_client_id").eq("notifications_opted_out", true).order("jobber_client_id").range(from, to),
    ),
    fetchAllRows<{ jobber_client_id: string; reason: string | null }>((from, to) =>
      supabaseServer
        .from("customer_intelligence_exclusions")
        .select("jobber_client_id, reason")
        .order("jobber_client_id")
        .order("exclusion_type")
        .range(from, to),
    ),
  ]);
  // Better to stop here than text someone who asked us not to.
  const problem = optedOut.error ?? marked.error;
  if (problem) throw new Error(problem.message);
  const never = new Set(optedOut.data.map((row) => row.jobber_client_id));
  const reasons = new Map<string, string>();
  for (const row of marked.data) {
    if (row.reason === "do_not_contact") never.add(row.jobber_client_id);
    else if (row.reason && row.reason !== "not_a_cancel") reasons.set(row.jobber_client_id, row.reason);
  }
  return { never, reasons };
}

export async function loadGroupPeople(): Promise<GroupPerson[]> {
  const since = new Date(Date.now() - 14 * 86_400_000).toISOString();
  const [customers, activity, waiting, blocked, outreach, texts] = await Promise.all([
    allCustomers(),
    loadCustomerActivity(),
    loadNeedsReply(),
    loadNoTexts(),
    fetchAllRows<{ jobber_client_id: string; reactivation_status: string | null; reactivation_next_follow_up_at: string | null }>((from, to) =>
      supabaseServer
        .from("customers")
        .select("jobber_client_id, reactivation_status, reactivation_next_follow_up_at")
        .not("reactivation_status", "is", null)
        .order("jobber_client_id")
        .range(from, to),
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
  const reached = new Map(outreach.data.map((row) => [row.jobber_client_id, row]));
  const whyNot = (id: string): string | null => {
    const reason = blocked.reasons.get(id);
    if (reason) return churnReasonLabel(reason).toLowerCase();
    const status = normalizeReactivationStatus(reached.get(id)?.reactivation_status ?? null);
    return DONE.has(status) ? status.replace(/_/g, " ") : null;
  };
  const waitingOn = new Set(waiting.map((thread) => thread.clientId));
  const texted = new Map<string, string>();
  for (const row of texts.data)
    if (row.jobber_client_id && !texted.has(row.jobber_client_id)) texted.set(row.jobber_client_id, phoenixDayOf(row.created_at));

  return customers
    .filter((customer) => customer.phone?.trim() && customer.full_name?.trim() && !blocked.never.has(customer.jobber_client_id))
    .map((customer) => {
      const mine = activity.get(customer.jobber_client_id);
      const again = reached.get(customer.jobber_client_id)?.reactivation_next_follow_up_at;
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
        // Back on a plan since then.
        no: mine?.plans.length ? null : whyNot(customer.jobber_client_id),
        askAgain: again ? phoenixDayOf(again) : null,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
