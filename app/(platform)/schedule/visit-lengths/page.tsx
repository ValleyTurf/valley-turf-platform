export const dynamic = "force-dynamic";
export const revalidate = 0;

// Schedule > Visit Lengths. Recurring jobs whose visits are scheduled for a
// different length than the crew's job timers say they really take (see
// lib/visitLengths.ts). Applying a length changes the end time of every
// upcoming visit for that job (start times stay) and is used for visits
// generated later.
import Link from "next/link";
import { loadVisitLengthSuggestions } from "@/lib/visitLengths";
import { formatMinutes, MIN_SAMPLES, SAMPLE_SIZE } from "@/lib/visitLengthLogic";
import { applyVisitLengths } from "./actions";

export default async function VisitLengthsPage({
  searchParams,
}: {
  searchParams: Promise<{ done?: string; error?: string }>;
}) {
  const { done, error } = await searchParams;
  const { suggestions, jobsChecked, jobsWithHistory } = await loadVisitLengthSuggestions();

  const allPairs = suggestions.map((s) => `${s.jobId}:${s.learnedMinutes}`).join(",");

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-4xl">
        <Link href="/schedule" className="text-sm font-semibold text-[#6b705c] hover:underline">
          &larr; Schedule
        </Link>

        <h1 className="mt-3 text-3xl font-bold">Visit Lengths</h1>
        <p className="mt-2 max-w-2xl text-sm text-[#6b705c]">
          How long each recurring job is scheduled for, next to how long it really takes from the crew&apos;s
          job timers (time on site, the middle of the last {SAMPLE_SIZE} timed visits, to the nearest 15
          minutes). Only jobs with at least {MIN_SAMPLES} timed visits and a difference of 15 minutes or
          more are listed. Applying keeps every visit&apos;s start time and moves its end time.
        </p>

        {done && <p className="mt-4 rounded-xl bg-green-50 p-3 text-sm font-semibold text-green-800">{done}</p>}
        {error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-semibold">
            {suggestions.length} job{suggestions.length === 1 ? "" : "s"} to adjust · {jobsWithHistory} of{" "}
            {jobsChecked} recurring jobs have timer history
          </p>

          {suggestions.length > 1 && (
            <form action={applyVisitLengths}>
              <input type="hidden" name="jobs" value={allPairs} />
              <button
                type="submit"
                className="rounded-xl bg-[#174734] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#226246]"
              >
                Apply all {suggestions.length}
              </button>
            </form>
          )}
        </div>

        <div className="mt-3 overflow-hidden rounded-2xl bg-white shadow">
          {suggestions.length === 0 ? (
            <p className="p-5 text-sm text-[#6b705c]">
              Every recurring job with enough timer history is already scheduled for about the right length.
            </p>
          ) : (
            <ul className="divide-y divide-[#f0eee6]">
              {suggestions.map((s) => (
                <li key={s.jobId} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    {s.jobberClientId ? (
                      <Link
                        href={`/customers/${encodeURIComponent(s.jobberClientId)}`}
                        className="font-semibold hover:underline"
                      >
                        {s.customerName}
                      </Link>
                    ) : (
                      <p className="font-semibold">{s.customerName}</p>
                    )}
                    <p className="truncate text-xs text-[#6b705c]">{s.title}</p>
                    <p className="mt-0.5 text-xs text-[#9c9887]">
                      Last {s.sampleCount} timed visits: {s.samples.map((m) => formatMinutes(m)).join(", ")}
                    </p>
                  </div>

                  <div className="text-right text-sm">
                    <p>
                      <span className="text-[#6b705c]">Scheduled</span>{" "}
                      <span className="font-semibold">{formatMinutes(s.scheduledMinutes)}</span>
                    </p>
                    <p>
                      <span className="text-[#6b705c]">Really takes</span>{" "}
                      <span className="font-bold">{formatMinutes(s.learnedMinutes)}</span>
                    </p>
                  </div>

                  <form action={applyVisitLengths}>
                    <input type="hidden" name="jobs" value={`${s.jobId}:${s.learnedMinutes}`} />
                    <button
                      type="submit"
                      className="rounded-lg border border-[#174734] px-3 py-1.5 text-xs font-bold transition hover:bg-[#f7f6f1]"
                    >
                      Use {formatMinutes(s.learnedMinutes)}
                      {s.futureVisitCount > 0 ? ` (${s.futureVisitCount} visits)` : ""}
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </main>
  );
}
