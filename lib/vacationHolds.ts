// Vacation hold (migration 140; Ryan, 2026-12-12, roadmap list 11 #1):
// pause a recurring customer between two dates without cancelling the
// job. Saving a hold removes the not-done visits of the customer's
// recurring jobs inside the window (reminders, My Day, schedule and
// auto-invoice all follow from the visits being gone), the generator
// skips those dates, a pay-ahead month that touches a hold is NOT
// charged automatically (Ryan is alerted and bills by hand), and
// service resumes by itself after the end date because the visits after
// it are untouched. Ending a hold early puts the remaining visits back.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { toPhoenixDateString } from "@/lib/phoenixDate";
import { listRecurringNativeJobsForClient, restoreRecurringVisits } from "@/lib/nativeJobs";
import { fetchHold, fetchHoldsByClient, type CustomerHold } from "@/lib/vacationHoldData";
import { addDaysTo, overlapsAny, validateHoldDates } from "@/lib/vacationHoldLogic";

const BUSINESS_UTC_OFFSET = "-07:00";

type Outcome<T> = { ok: true; value: T } | { ok: false; error: string };

export function phoenixToday(): string {
  return toPhoenixDateString(new Date().toISOString()) ?? new Date().toISOString().slice(0, 10);
}

export async function listHoldsForClient(jobberClientId: string): Promise<CustomerHold[]> {
  const map = await fetchHoldsByClient(phoenixToday(), [jobberClientId]);
  return map.get(jobberClientId) ?? [];
}

// Removes the recurring visits in [fromDate, toDate] (Phoenix days, not
// yet done). Visits already on an invoice leave an audit row like the
// Skip button does, so the digest flags money taken for them.
async function removeHeldVisits(
  jobberClientId: string,
  fromDate: string,
  toDate: string
): Promise<Outcome<number>> {
  const jobs = await listRecurringNativeJobsForClient(jobberClientId);
  if (!jobs.ok) return jobs;
  if (jobs.value.length === 0) return { ok: true, value: 0 };

  const jobIds = jobs.value.map((job) => job.jobId);
  const startAt = `${fromDate}T00:00:00${BUSINESS_UTC_OFFSET}`;
  const endAt = `${addDaysTo(toDate, 1)}T00:00:00${BUSINESS_UTC_OFFSET}`;

  const { data: visits, error: visitsError } = await supabaseServer
    .from("jobber_visits")
    .select("jobber_visit_id, jobber_job_id, start_at, title, customer_name, jobber_invoice_id")
    .in("jobber_job_id", jobIds)
    .eq("source", "native")
    .is("completed_at", null)
    .gte("start_at", startAt)
    .lt("start_at", endAt);

  if (visitsError) return { ok: false, error: visitsError.message };
  if (!visits || visits.length === 0) return { ok: true, value: 0 };

  const { error: deleteError } = await supabaseServer
    .from("jobber_visits")
    .delete()
    .in(
      "jobber_visit_id",
      visits.map((visit) => visit.jobber_visit_id as string)
    );

  if (deleteError) return { ok: false, error: deleteError.message };

  const invoiced = visits.filter((visit) => visit.jobber_invoice_id);
  if (invoiced.length > 0) {
    const { error: auditError } = await supabaseServer.from("audit_log").insert(
      invoiced.map((visit) => ({
        actor_name: "System",
        action: "delete",
        entity_type: "visit",
        entity_id: visit.jobber_visit_id as string,
        entity_label: "Vacation hold",
        changes: {
          jobber_job_id: { before: visit.jobber_job_id, after: null },
          start_at: { before: visit.start_at, after: null },
          title: { before: visit.title, after: null },
          customer_name: { before: visit.customer_name, after: null },
          jobber_invoice_id: { before: visit.jobber_invoice_id, after: null },
        },
      }))
    );
    if (auditError) console.error("Couldn't record invoiced visits removed by a hold:", auditError.message);
  }

  return { ok: true, value: visits.length };
}

export async function createVacationHold(params: {
  jobberClientId: string;
  startDate: string;
  endDate: string;
  reason: string | null;
  createdByName: string | null;
}): Promise<Outcome<CustomerHold & { visitsRemoved: number }>> {
  const today = phoenixToday();
  const invalid = validateHoldDates(params.startDate, params.endDate, today);
  if (invalid) return { ok: false, error: invalid };

  const existing = await listHoldsForClient(params.jobberClientId);
  if (overlapsAny({ startDate: params.startDate, endDate: params.endDate }, existing)) {
    return { ok: false, error: "This customer already has a hold during those dates." };
  }

  const { data, error } = await supabaseServer
    .from("customer_holds")
    .insert({
      jobber_client_id: params.jobberClientId,
      start_date: params.startDate,
      end_date: params.endDate,
      reason: params.reason?.trim().slice(0, 200) || null,
      created_by_name: params.createdByName,
    })
    .select("id")
    .single();

  if (error || !data) {
    return {
      ok: false,
      error: /customer_holds/.test(error?.message ?? "")
        ? "Run migration 140 in Supabase first."
        : error?.message ?? "Couldn't save the hold.",
    };
  }

  // Nothing before today is touched: a visit that already happened (or
  // was missed) isn't the hold's business.
  const fromDate = params.startDate > today ? params.startDate : today;
  const removed = await removeHeldVisits(params.jobberClientId, fromDate, params.endDate);

  if (!removed.ok) {
    await supabaseServer.from("customer_holds").delete().eq("id", data.id);
    return { ok: false, error: `Couldn't remove the visits: ${removed.error}` };
  }

  await supabaseServer.from("customer_holds").update({ visits_removed: removed.value }).eq("id", data.id);

  const hold = await fetchHold(data.id as string);
  if (!hold) return { ok: false, error: "Saved, but couldn't read the hold back." };

  return { ok: true, value: { ...hold, visitsRemoved: removed.value } };
}

// Ends a hold now. A hold that hasn't started is removed entirely; one
// that's running ends yesterday. Either way the visits from today to the
// old end date are put back on the job's normal cadence.
export async function endVacationHold(holdId: string): Promise<Outcome<{ hold: CustomerHold; visitsRestored: number }>> {
  const hold = await fetchHold(holdId);
  if (!hold) return { ok: false, error: "That hold wasn't found." };

  const today = phoenixToday();
  if (hold.endDate < today) return { ok: false, error: "That hold is already over." };

  const yesterday = addDaysTo(today, -1);

  if (hold.startDate >= today || yesterday < hold.startDate) {
    const { error } = await supabaseServer.from("customer_holds").delete().eq("id", hold.id);
    if (error) return { ok: false, error: error.message };
  } else {
    const { error } = await supabaseServer
      .from("customer_holds")
      .update({ end_date: yesterday, ended_early_at: new Date().toISOString() })
      .eq("id", hold.id);
    if (error) return { ok: false, error: error.message };
  }

  const fromDate = hold.startDate > today ? hold.startDate : today;
  const restored = await restoreRecurringVisits(hold.clientId, fromDate, hold.endDate);

  if (!restored.ok) {
    return { ok: false, error: `Hold ended, but couldn't put the visits back: ${restored.error}` };
  }

  return { ok: true, value: { hold, visitsRestored: restored.value } };
}
