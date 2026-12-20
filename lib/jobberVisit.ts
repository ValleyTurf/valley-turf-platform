// Visit changes (reschedule, skip, complete) are made only in this app's
// own tables now. Each caller (schedule/actions.ts, my-day/actions.ts)
// does the local update itself once these return ok.
//
// 2026-12-20, Jobber disconnect: these used to send the same change to
// Jobber for any visit still marked as Jobber-sourced. Nothing is edited
// in Jobber anymore, so that path is gone; the function names stay so the
// callers didn't have to change.
import "server-only";

export type MutationOutcome<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

export async function rescheduleJobberVisit(params: {
  visitId: string;
  date: string; // YYYY-MM-DD, Phoenix-local
  startTime: string | null; // HH:MM, Phoenix-local
  endTime: string | null; // HH:MM, Phoenix-local
}): Promise<MutationOutcome<null>> {
  void params;
  return { ok: true, value: null };
}

export async function skipJobberVisit(visitId: string): Promise<MutationOutcome<null>> {
  void visitId;
  return { ok: true, value: null };
}

export async function completeJobberVisit(
  visitId: string
): Promise<MutationOutcome<{ completedAt: string | null }>> {
  void visitId;
  return { ok: true, value: { completedAt: null } };
}
