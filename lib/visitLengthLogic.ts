// Pure logic for "learn real visit lengths" (Schedule > Visit Lengths).
//
// A visit's real length is wall-clock time on site: the union of every
// crew member's timer segments on it, so two people working the same hour
// count as one hour, and a stop/start break isn't counted.

export type TimerSegment = { startedAt: string; stoppedAt: string };

export function onSiteMinutes(segments: TimerSegment[]): number {
  const ranges = segments
    .map((segment) => [new Date(segment.startedAt).getTime(), new Date(segment.stoppedAt).getTime()] as const)
    .filter(([start, stop]) => Number.isFinite(start) && Number.isFinite(stop) && stop > start)
    .sort((a, b) => a[0] - b[0]);

  let total = 0;
  let currentStart: number | null = null;
  let currentEnd = 0;

  for (const [start, stop] of ranges) {
    if (currentStart === null || start > currentEnd) {
      if (currentStart !== null) total += currentEnd - currentStart;
      currentStart = start;
      currentEnd = stop;
    } else if (stop > currentEnd) {
      currentEnd = stop;
    }
  }

  if (currentStart !== null) total += currentEnd - currentStart;

  return total / 60_000;
}

// A visit shorter than this or longer than that is almost certainly a
// timer someone forgot to start properly or forgot to stop.
export const MIN_REAL_MINUTES = 10;
export const MAX_REAL_MINUTES = 480;
// Learned from this many most recent timed visits, and only suggested once
// there are at least MIN_SAMPLES of them.
export const SAMPLE_SIZE = 6;
export const MIN_SAMPLES = 3;
// Only worth changing the schedule for a difference this big.
export const MIN_DIFFERENCE_MINUTES = 15;

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// Rounded to the nearest 15 minutes, never under 15.
export function roundToQuarterHour(minutes: number): number {
  return Math.max(15, Math.round(minutes / 15) * 15);
}

export type LearnedLength = { minutes: number; sampleCount: number; samples: number[] };

// samples: real minutes per visit, newest first.
export function learnVisitLength(samples: number[]): LearnedLength | null {
  const usable = samples.filter((m) => m >= MIN_REAL_MINUTES && m <= MAX_REAL_MINUTES).slice(0, SAMPLE_SIZE);

  if (usable.length < MIN_SAMPLES) return null;

  return { minutes: roundToQuarterHour(median(usable)), sampleCount: usable.length, samples: usable };
}

export function worthChanging(scheduledMinutes: number, learnedMinutes: number): boolean {
  return Math.abs(scheduledMinutes - learnedMinutes) >= MIN_DIFFERENCE_MINUTES;
}

export function formatMinutes(minutes: number): string {
  const rounded = Math.round(minutes);
  const hours = Math.floor(rounded / 60);
  const rest = rounded % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}
