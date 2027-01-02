// Schedule > Visit Lengths: compares how long each recurring job's visits
// are scheduled for with how long the crew's job timers say they really
// take, and applies the real length to the job's future visits. Learning
// rules are in lib/visitLengthLogic.ts.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { fetchJobVisitDurations } from "@/lib/nativeJobs";
import {
  learnVisitLength,
  onSiteMinutes,
  worthChanging,
  type TimerSegment,
} from "@/lib/visitLengthLogic";
import { hasSetTime } from "@/lib/visitTime";

const HISTORY_DAYS = 365;

export type VisitLengthSuggestion = {
  jobId: string;
  jobberClientId: string | null;
  customerName: string;
  title: string;
  // Null when none of its visits has a time set.
  scheduledMinutes: number | null;
  learnedMinutes: number;
  sampleCount: number;
  samples: number[];
  futureVisitCount: number;
};

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export async function loadVisitLengthSuggestions(): Promise<{
  suggestions: VisitLengthSuggestion[];
  jobsChecked: number;
  jobsWithHistory: number;
}> {
  const { data: jobs } = await supabaseServer
    .from("jobber_jobs")
    .select("jobber_job_id, jobber_client_id, customer_name, title")
    .eq("source", "native")
    .not("job_status", "in", "(archived,completed)")
    .not("recurrence_frequency", "is", null);

  const jobRows = jobs ?? [];
  const jobIds = jobRows.map((job) => job.jobber_job_id as string);

  if (jobIds.length === 0) return { suggestions: [], jobsChecked: 0, jobsWithHistory: 0 };

  const since = new Date(Date.now() - HISTORY_DAYS * 86_400_000).toISOString();
  const nowIso = new Date().toISOString();

  const pastVisits: { jobber_visit_id: string; jobber_job_id: string; start_at: string }[] = [];
  const futureVisits: { jobber_job_id: string; start_at: string; end_at: string | null; duration_minutes: number | null }[] = [];

  for (const ids of chunk(jobIds, 150)) {
    const [past, future] = await Promise.all([
      fetchAllRows<(typeof pastVisits)[number]>((from, to) =>
        supabaseServer
          .from("jobber_visits")
          .select("jobber_visit_id, jobber_job_id, start_at")
          .in("jobber_job_id", ids)
          .not("completed_at", "is", null)
          .gte("start_at", since)
          .order("start_at", { ascending: false })
          .order("jobber_visit_id")
          .range(from, to)
      ),
      fetchAllRows<(typeof futureVisits)[number]>((from, to) =>
        supabaseServer
          .from("jobber_visits")
          .select("jobber_job_id, start_at, end_at, duration_minutes")
          .in("jobber_job_id", ids)
          .is("completed_at", null)
          .gt("start_at", nowIso)
          .order("start_at", { ascending: true })
          .order("jobber_visit_id")
          .range(from, to)
      ),
    ]);

    pastVisits.push(...past.data);
    futureVisits.push(...future.data);
  }

  const segmentsByVisit = new Map<string, TimerSegment[]>();

  for (const ids of chunk(pastVisits.map((visit) => visit.jobber_visit_id), 200)) {
    const { data: logs } = await supabaseServer
      .from("visit_time_logs")
      .select("jobber_visit_id, started_at, stopped_at")
      .in("jobber_visit_id", ids)
      .not("stopped_at", "is", null);

    for (const log of logs ?? []) {
      const list = segmentsByVisit.get(log.jobber_visit_id as string) ?? [];
      list.push({ startedAt: log.started_at as string, stoppedAt: log.stopped_at as string });
      segmentsByVisit.set(log.jobber_visit_id as string, list);
    }
  }

  // Real minutes per job, newest visit first (pastVisits is newest first).
  const samplesByJob = new Map<string, number[]>();
  for (const visit of pastVisits) {
    const segments = segmentsByVisit.get(visit.jobber_visit_id);
    if (!segments) continue;
    const list = samplesByJob.get(visit.jobber_job_id) ?? [];
    list.push(onSiteMinutes(segments));
    samplesByJob.set(visit.jobber_job_id, list);
  }

  const nextByJob = new Map<string, (typeof futureVisits)[number]>();
  const futureCountByJob = new Map<string, number>();
  for (const visit of futureVisits) {
    // One with no time set runs midnight to midnight, which isn't its length.
    if (!nextByJob.has(visit.jobber_job_id) && hasSetTime(visit.start_at)) nextByJob.set(visit.jobber_job_id, visit);
    futureCountByJob.set(visit.jobber_job_id, (futureCountByJob.get(visit.jobber_job_id) ?? 0) + 1);
  }

  const savedDurations = await fetchJobVisitDurations(jobIds);
  const suggestions: VisitLengthSuggestion[] = [];

  for (const job of jobRows) {
    const jobId = job.jobber_job_id as string;
    const learned = learnVisitLength(samplesByJob.get(jobId) ?? []);
    if (!learned) continue;

    const next = nextByJob.get(jobId);
    const nextMinutes =
      next && next.end_at
        ? Math.round((new Date(next.end_at).getTime() - new Date(next.start_at).getTime()) / 60_000)
        : next?.duration_minutes ?? null;
    const scheduledMinutes = nextMinutes ?? savedDurations.get(jobId) ?? null;

    if (scheduledMinutes !== null && !worthChanging(scheduledMinutes, learned.minutes)) continue;

    suggestions.push({
      jobId,
      jobberClientId: (job.jobber_client_id as string | null) ?? null,
      customerName: (job.customer_name as string | null) ?? "Customer",
      title: (job.title as string | null) ?? "Service",
      scheduledMinutes,
      learnedMinutes: learned.minutes,
      sampleCount: learned.sampleCount,
      samples: learned.samples,
      futureVisitCount: futureCountByJob.get(jobId) ?? 0,
    });
  }

  const off = (s: VisitLengthSuggestion) => (s.scheduledMinutes === null ? 0 : Math.abs(s.learnedMinutes - s.scheduledMinutes));
  suggestions.sort(
    (a, b) =>
      off(b) - off(a) ||
      a.customerName.localeCompare(b.customerName)
  );

  return {
    suggestions,
    jobsChecked: jobIds.length,
    jobsWithHistory: Array.from(samplesByJob.keys()).filter((id) => jobIds.includes(id)).length,
  };
}

// Sets a job's visit length: saved on the job for visits generated later,
// and applied now to every future visit already on the schedule (same
// start time, new end time).
export async function applyVisitLength(
  jobId: string,
  minutes: number
): Promise<{ ok: true; visitsUpdated: number; savedOnJob: boolean } | { ok: false; error: string }> {
  if (!jobId || !Number.isInteger(minutes) || minutes < 15 || minutes > 600) {
    return { ok: false, error: "Pick a length between 15 minutes and 10 hours." };
  }

  const { error: jobError } = await supabaseServer
    .from("jobber_jobs")
    .update({ visit_duration_minutes: minutes, updated_at: new Date().toISOString() })
    .eq("jobber_job_id", jobId);

  const { data: visits, error: visitsError } = await supabaseServer
    .from("jobber_visits")
    .select("jobber_visit_id, start_at")
    .eq("jobber_job_id", jobId)
    .is("completed_at", null)
    .gt("start_at", new Date().toISOString());

  if (visitsError) return { ok: false, error: visitsError.message };

  let visitsUpdated = 0;

  for (const visit of visits ?? []) {
    const start = new Date(visit.start_at as string).getTime();
    if (!Number.isFinite(start)) continue;

    const { error } = await supabaseServer
      .from("jobber_visits")
      .update({
        // Visits with no time set stay that way.
        ...(hasSetTime(visit.start_at as string) ? { end_at: new Date(start + minutes * 60_000).toISOString() } : {}),
        duration_minutes: minutes,
        updated_at: new Date().toISOString(),
      })
      .eq("jobber_visit_id", visit.jobber_visit_id as string);

    if (error) return { ok: false, error: error.message };
    visitsUpdated += 1;
  }

  return { ok: true, visitsUpdated, savedOnJob: !jobError };
}
