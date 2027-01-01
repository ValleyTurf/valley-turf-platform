// Each person's visits for the Crew page: the ones they're assigned on the
// Schedule (Ryan, 2027-01-01: "those should match"), with the time from their
// own job timer where they ran one.
import "server-only";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { phoenixDayOf } from "@/lib/phoenixDate";
import { selectByIds } from "@/lib/selectByIds";
import { segmentMinutes } from "@/lib/shiftHours";
import { supabaseServer } from "@/lib/supabase-server";

// Phoenix doesn't observe daylight saving, so the offset never changes.
const PHOENIX = "-07:00";

type VisitRow = { jobber_visit_id: string; customer_name: string | null; title: string | null; start_at: string };
type TimeLogRow = { id: string; jobber_visit_id: string; user_id: string; started_at: string; stopped_at: string | null };

export type CrewVisit = { id: string; day: string; customer: string; title: string | null; minutes: number | null };

export async function getCrewVisits(startDate: string, endDate: string): Promise<Map<string, CrewVisit[]>> {
  const visits = await fetchAllRows<VisitRow>((from, to) =>
    supabaseServer
      .from("jobber_visits")
      .select("jobber_visit_id, customer_name, title, start_at")
      // The Schedule's own rule (lib/scheduleData.ts): a cancelled job's
      // visits are left out unless they were already done.
      .or("job_status.is.null,job_status.neq.archived,completed_at.not.is.null")
      .gte("start_at", `${startDate}T00:00:00${PHOENIX}`)
      .lte("start_at", `${endDate}T23:59:59${PHOENIX}`)
      .order("jobber_visit_id")
      .range(from, to),
  );
  if (visits.error) throw new Error(`Couldn't load visits: ${visits.error.message}`);

  const ids = visits.data.map((visit) => visit.jobber_visit_id);
  const [assigned, timers] = await Promise.all([
    selectByIds<{ jobber_visit_id: string; assigned_user_id: string }>(
      "visit_assignments",
      "jobber_visit_id, assigned_user_id",
      "jobber_visit_id",
      ids,
    ),
    selectByIds<TimeLogRow>("visit_time_logs", "id, jobber_visit_id, user_id, started_at, stopped_at", "jobber_visit_id", ids, (query) =>
      query.not("stopped_at", "is", null),
    ),
  ]);
  const problem = assigned.error ?? timers.error;
  if (problem) throw new Error(`Couldn't load who did which visit: ${problem}`);

  // Stopped and started again still counts as one visit.
  const minutes = new Map<string, number>();
  for (const log of timers.rows) {
    const key = `${log.user_id}:${log.jobber_visit_id}`;
    minutes.set(key, (minutes.get(key) ?? 0) + segmentMinutes({ clockedInAt: log.started_at, clockedOutAt: log.stopped_at }));
  }

  const byId = new Map(visits.data.map((visit) => [visit.jobber_visit_id, visit]));
  const byUser = new Map<string, CrewVisit[]>();
  for (const { jobber_visit_id: id, assigned_user_id: userId } of assigned.rows) {
    const visit = byId.get(id);
    if (!visit) continue;
    byUser.set(userId, [
      ...(byUser.get(userId) ?? []),
      {
        id,
        day: phoenixDayOf(visit.start_at),
        customer: visit.customer_name || "Unnamed Customer",
        title: visit.title,
        minutes: minutes.get(`${userId}:${id}`) ?? null,
      },
    ]);
  }
  for (const list of byUser.values()) list.sort((a, b) => b.day.localeCompare(a.day) || a.customer.localeCompare(b.customer));
  return byUser;
}
