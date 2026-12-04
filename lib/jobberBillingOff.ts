import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { pickSwitchedAt } from "@/lib/jobberBillingOffLogic";

export type JobberBillingState = {
  // False until migration 133 has been run.
  available: boolean;
  // jobber_client_id -> when it was marked done
  doneAt: Map<string, string>;
  // jobber_client_id -> best guess at when they switched to native
  switchedAt: Map<string, string>;
};

export async function getJobberBillingState(): Promise<JobberBillingState> {
  const [done, invites, methods] = await Promise.all([
    fetchAllRows<{ jobber_client_id: string; jobber_billing_off_at: string | null }>((from, to) =>
      supabaseServer
        .from("customers")
        .select("jobber_client_id, jobber_billing_off_at")
        .not("jobber_client_id", "is", null)
        .not("jobber_billing_off_at", "is", null)
        .order("jobber_client_id", { ascending: true })
        .range(from, to)
    ),
    fetchAllRows<{ jobber_client_id: string; switched_at: string | null }>((from, to) =>
      supabaseServer
        .from("native_migration_invites")
        .select("jobber_client_id, switched_at")
        .not("switched_at", "is", null)
        .order("switched_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to)
    ),
    fetchAllRows<{ jobber_client_id: string; updated_at: string | null }>((from, to) =>
      supabaseServer
        .from("customer_payment_methods")
        .select("jobber_client_id, updated_at")
        .not("stripe_payment_method_id", "is", null)
        .order("jobber_client_id", { ascending: true })
        .range(from, to)
    ),
  ]);

  const inviteSwitched = new Map<string, string>();
  for (const invite of invites.data) {
    if (invite.switched_at && !inviteSwitched.has(invite.jobber_client_id)) {
      inviteSwitched.set(invite.jobber_client_id, invite.switched_at);
    }
  }

  const switchedAt = new Map<string, string>();
  const methodDates = new Map(methods.data.map((m) => [m.jobber_client_id, m.updated_at]));
  for (const id of new Set([...inviteSwitched.keys(), ...methodDates.keys()])) {
    const date = pickSwitchedAt(inviteSwitched.get(id) ?? null, methodDates.get(id) ?? null);
    if (date) switchedAt.set(id, date);
  }

  // A missing column (migration 133 not run yet) shows up as an error here.
  if (done.error) {
    return { available: false, doneAt: new Map(), switchedAt };
  }

  const doneAt = new Map<string, string>();
  for (const row of done.data) {
    if (row.jobber_billing_off_at) doneAt.set(row.jobber_client_id, row.jobber_billing_off_at);
  }

  return { available: true, doneAt, switchedAt };
}

// Marks customers as done (or puts them back on the list) in chunks.
export async function setJobberBillingOff(
  jobberClientIds: string[],
  done: boolean
): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  const value = done ? new Date().toISOString() : null;
  let count = 0;

  for (let i = 0; i < jobberClientIds.length; i += 200) {
    const chunk = jobberClientIds.slice(i, i + 200);
    const { error } = await supabaseServer
      .from("customers")
      .update({ jobber_billing_off_at: value })
      .in("jobber_client_id", chunk);

    if (error) {
      return {
        ok: false,
        error: error.message.includes("jobber_billing_off_at")
          ? "Run migration 133 in Supabase first (it adds the column that remembers this)."
          : error.message,
      };
    }

    count += chunk.length;
  }

  return { ok: true, count };
}
