// Job reads and changes, made only in this app's own tables.
//
// 2026-12-20, Jobber disconnect: this file used to create, read and edit
// jobs through Jobber's API for anything still marked as Jobber-sourced.
// Nothing is created or edited in Jobber anymore, so that's gone. Reads
// come from the local copy of every job (any source); changes go to the
// native job functions, and an old Jobber-sourced job that was never
// moved over says so instead of silently doing nothing. The names stay
// so callers didn't have to change.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import {
  isNativelyManagedJob,
  fetchNativeJobDetails,
  editNativeJob,
  setNativeJobPrice,
  setNativeJobLineItems,
  type NativeLineItemInput,
  cancelNativeJob,
  reopenNativeJob,
} from "@/lib/nativeJobs";

export type { NativeLineItemInput } from "@/lib/nativeJobs";

export type MutationOutcome<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

// Kept in lockstep with lib/nativeRecurrence.ts's RecurrenceFrequency
// (app/(platform)/jobs/[id]/edit/actions.ts imports this one).
export type RecurrenceFrequency =
  | "weekly"
  | "biweekly"
  | "bimonthly"
  | "monthly"
  | "quarterly"
  | "triannual"
  | "semiannual";

export type JobDetails = {
  id: string;
  jobNumber: string | null;
  title: string | null;
  instructions: string | null;
  jobStatus: string | null;
  lineItems: {
    id: string;
    name: string | null;
    unitPrice: number | null;
    // A line item's extra description (e.g. the included-services list).
    details: string | null;
  }[];
};

const OLD_JOBBER_JOB =
  "This is an old job from Jobber that was never moved into this app, so it can't be changed here. Create a new job for this customer instead.";

export async function fetchJobDetails(jobId: string): Promise<JobDetails | null> {
  const native = await fetchNativeJobDetails(jobId);
  if (native) return native;

  // An old Jobber-sourced job: read the local copy (single price line).
  const { data, error } = await supabaseServer
    .from("jobber_jobs")
    .select("jobber_job_id, job_number, title, instructions, job_status, total")
    .eq("jobber_job_id", jobId)
    .maybeSingle();

  if (error || !data) return null;

  return {
    id: data.jobber_job_id as string,
    jobNumber: (data.job_number as string | null) ?? null,
    title: (data.title as string | null) ?? null,
    instructions: (data.instructions as string | null) ?? null,
    jobStatus: (data.job_status as string | null) ?? null,
    lineItems:
      data.total != null
        ? [
            {
              id: `${data.jobber_job_id}-price`,
              name: (data.title as string | null) ?? null,
              unitPrice: Number(data.total),
              details: null,
            },
          ]
        : [],
  };
}

export async function editJobberJob(params: {
  jobId: string;
  title?: string | null;
  instructions?: string | null;
  startDate?: string | null;
  recurrence?: RecurrenceFrequency | null;
  updateSchedule?: boolean;
}): Promise<MutationOutcome<{ jobId: string }>> {
  if (!(await isNativelyManagedJob(params.jobId))) return { ok: false, error: OLD_JOBBER_JOB };
  return editNativeJob(params);
}

export async function setJobberJobPrice(
  jobId: string,
  title: string,
  price: number
): Promise<MutationOutcome<null>> {
  void title;
  if (!(await isNativelyManagedJob(jobId))) return { ok: false, error: OLD_JOBBER_JOB };
  return setNativeJobPrice(jobId, price);
}

export async function setJobberJobLineItems(
  jobId: string,
  title: string,
  items: NativeLineItemInput[]
): Promise<MutationOutcome<null>> {
  void title;
  if (!(await isNativelyManagedJob(jobId))) return { ok: false, error: OLD_JOBBER_JOB };
  return setNativeJobLineItems(jobId, items);
}

export async function cancelJobberJob(jobId: string): Promise<MutationOutcome<null>> {
  if (!(await isNativelyManagedJob(jobId))) return { ok: false, error: OLD_JOBBER_JOB };
  return cancelNativeJob(jobId);
}

export async function reopenJobberJob(jobId: string): Promise<MutationOutcome<null>> {
  if (!(await isNativelyManagedJob(jobId))) return { ok: false, error: OLD_JOBBER_JOB };
  return reopenNativeJob(jobId);
}
