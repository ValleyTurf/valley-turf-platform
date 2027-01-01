// Time per visit for the Crew page: minutes from each person's job timers,
// one figure per visit they worked. Just time (Ryan's call, 2026-09-11):
// there's no expected cost per job in this app to compare against.
import "server-only";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { supabaseServer } from "@/lib/supabase-server";
import { segmentMinutes } from "@/lib/shiftHours";

// Same fixed-offset assumption used throughout this app (Phoenix doesn't
// observe DST -- see lib/nativeJobs.ts's BUSINESS_UTC_OFFSET,
// lib/visitReminders.ts).
const BUSINESS_UTC_OFFSET = "-07:00";

type TimeLogRow = {
  id: string;
  jobber_visit_id: string;
  user_id: string;
  started_at: string;
  stopped_at: string | null;
};

// Minutes for each visit, by person.
export async function getVisitTimesByUser(startDate: string, endDate: string): Promise<Map<string, number[]>> {
  const { data, error } = await fetchAllRows<TimeLogRow>((from, to) =>
    supabaseServer
      .from("visit_time_logs")
      .select("id, jobber_visit_id, user_id, started_at, stopped_at")
      .not("stopped_at", "is", null)
      .gte("started_at", `${startDate}T00:00:00${BUSINESS_UTC_OFFSET}`)
      .lte("started_at", `${endDate}T23:59:59${BUSINESS_UTC_OFFSET}`)
      .order("id")
      .range(from, to),
  );
  if (error) throw new Error(`Couldn't load visit time logs: ${error.message}`);

  // A visit can have more than one start/stop segment for the same
  // person (paused and resumed) -- sum minutes per (user, visit) pair
  // first, so a paused visit counts as ONE visit in the average, not two.
  const minutesByUserVisit = new Map<string, number>();
  for (const log of data) {
    const key = `${log.user_id}:${log.jobber_visit_id}`;
    const minutes = segmentMinutes({
      clockedInAt: log.started_at,
      clockedOutAt: log.stopped_at,
    });
    minutesByUserVisit.set(key, (minutesByUserVisit.get(key) ?? 0) + minutes);
  }

  const visitMinutesByUser = new Map<string, number[]>();
  for (const [key, minutes] of minutesByUserVisit) {
    const userId = key.split(":")[0];
    const list = visitMinutesByUser.get(userId) ?? [];
    list.push(minutes);
    visitMinutesByUser.set(userId, list);
  }

  return visitMinutesByUser;
}
