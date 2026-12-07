// What time to record for something a crew member did on a phone with no
// signal, then sent later. Pure (no imports) so the server actions and the
// tests share it.
//
// The phone's own clock is trusted, with two guards: a time in the future
// (a phone clock that is ahead) is pulled back to now, and anything older
// than a week is treated as a bad clock and recorded as now.
export const MAX_QUEUED_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function resolveQueuedTime(atIso: string | null | undefined, now: Date = new Date()): string {
  if (!atIso) return now.toISOString();

  const at = new Date(atIso).getTime();
  const nowMs = now.getTime();

  if (!Number.isFinite(at)) return now.toISOString();
  if (at < nowMs - MAX_QUEUED_AGE_MS) return now.toISOString();

  return new Date(Math.min(at, nowMs)).toISOString();
}

// A stop time can never be before its start (two phones, a clock change).
export function stopTimeAfterStart(startIso: string, stopIso: string): string {
  return new Date(Math.max(new Date(startIso).getTime(), new Date(stopIso).getTime())).toISOString();
}
