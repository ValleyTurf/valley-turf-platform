// Past visits and their photos for the customer portal. Photos come from
// the same visit notes staff see on the visit page (visit_notes), but only
// the photos are returned: staff note text can hold internal details (gate
// codes, complaints), so it is never sent to the portal. Everything is
// scoped to the signed-in customer's jobber_client_id.
import "server-only";
import { customerServiceName } from "@/lib/serviceNames";
import { supabaseServer } from "@/lib/supabase-server";
import { getPastVisits } from "@/lib/customerVisitData";
import { getVisitNotesForClient } from "@/lib/visitNotes";
import { bookedVisitIds } from "@/lib/bookingConfirmation";
import { describeVisit, isCompletedVisit, portalPlans, type PortalPlan } from "@/lib/portalLogic";
import { findIncludedItems } from "@/lib/serviceIncludedItems";

export type PortalVisit = {
  visitId: string;
  service: string;
  startAt: string | null;
  photoUrls: string[];
};

export async function listPortalVisits(jobberClientId: string): Promise<PortalVisit[]> {
  const [visits, noteGroups] = await Promise.all([
    getPastVisits(jobberClientId),
    getVisitNotesForClient(jobberClientId),
  ]);

  const photosByVisit = new Map<string, string[]>();
  for (const group of noteGroups) {
    photosByVisit.set(
      group.jobberVisitId,
      group.notes.flatMap((note) => note.photoUrls)
    );
  }

  return visits
    .filter((visit) => isCompletedVisit(visit.visit_status, visit.completed_at))
    .map((visit) => ({
      visitId: visit.jobber_visit_id,
      service: customerServiceName(visit.title),
      startAt: visit.start_at,
      photoUrls: photosByVisit.get(visit.jobber_visit_id) ?? [],
    }));
}

// One visit, only if it really belongs to this customer.
export async function getPortalVisit(
  jobberClientId: string,
  visitId: string
): Promise<PortalVisit | null> {
  const { data } = await supabaseServer
    .from("jobber_visits")
    .select("jobber_visit_id, jobber_client_id, title, start_at, visit_status, completed_at")
    .eq("jobber_visit_id", visitId)
    .maybeSingle();

  if (!data || data.jobber_client_id !== jobberClientId) return null;
  if (!isCompletedVisit(data.visit_status as string | null, data.completed_at as string | null)) {
    return null;
  }

  const noteGroups = await getVisitNotesForClient(jobberClientId);
  const photoUrls = noteGroups
    .filter((group) => group.jobberVisitId === visitId)
    .flatMap((group) => group.notes.flatMap((note) => note.photoUrls));

  return {
    visitId,
    service: customerServiceName(data.title as string | null),
    startAt: data.start_at as string | null,
    photoUrls,
  };
}

export type UpcomingVisit = { visitId: string; service: string; when: string };

export async function listUpcomingVisits(jobberClientId: string, limit = 5): Promise<UpcomingVisit[]> {
  const now = new Date();
  const { data } = await supabaseServer
    .from("jobber_visits")
    .select("jobber_visit_id, title, start_at")
    .eq("jobber_client_id", jobberClientId)
    .gte("start_at", now.toISOString())
    // Visits on archived (closed-out) jobs are not real upcoming service.
    .or("job_status.is.null,job_status.neq.archived")
    .order("start_at", { ascending: true })
    .limit(limit);

  const visits = data ?? [];
  const booked = await bookedVisitIds(visits);
  return visits.map((visit) => ({
    visitId: visit.jobber_visit_id as string,
    service: customerServiceName(visit.title as string | null),
    when: describeVisit(visit.start_at as string | null, now, booked.has(visit.jobber_visit_id as string))?.label ?? "Date to be confirmed",
  }));
}

// Their recurring plan (or plans) and what's included, same lists as quotes.
export async function loadPortalPlans(jobberClientId: string): Promise<(PortalPlan & { included: string[] })[]> {
  const [{ data: jobs }, { data: items }] = await Promise.all([
    supabaseServer
      .from("jobber_jobs")
      .select("title, total, recurrence_frequency")
      .eq("jobber_client_id", jobberClientId)
      .not("recurrence_frequency", "is", null)
      .is("recurrence_cancelled_at", null)
      .or("job_status.is.null,job_status.not.in.(archived,completed)"),
    supabaseServer.from("service_included_items").select("service_name, item, sort_order"),
  ]);
  const rows = (items ?? []).map((row) => ({
    serviceName: row.service_name as string,
    item: row.item as string,
    sortOrder: row.sort_order as number,
  }));
  return portalPlans(jobs ?? []).map((plan) => ({ ...plan, included: findIncludedItems(rows, plan.includedFrom) }));
}
