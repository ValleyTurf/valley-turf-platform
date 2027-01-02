// Puts a visit on the schedule from Messages, for the day and time in a text
// (lib/bookingText.ts): moves one they already have, gives a date to a job
// waiting for one, or makes a new one-time job.
import "server-only";
import { rescheduleVisit } from "@/app/(platform)/schedule/actions";
import { recordAuditLog, type AuditActor } from "@/lib/auditLog";
import { timeLabel, type Bookable, type DayVisit } from "@/lib/bookingText";
import { isFinished } from "@/lib/jobListLogic";
import { createNativeJob, editNativeJob, type RecurrenceFrequency } from "@/lib/nativeJobs";
import { phoenixDayOf, phoenixToday } from "@/lib/phoenixDate";
import { isFrequency, planPrice } from "@/lib/recurringRevenueLogic";
import { serviceLabel } from "@/lib/serviceLabel";
import { shortDay } from "@/lib/shortDay";
import { supabaseServer } from "@/lib/supabase-server";
import { hasSetTime, timePlus, usualMinutes } from "@/lib/visitTime";

type VisitRow = {
  jobber_visit_id: string;
  jobber_job_id: string | null;
  customer_name: string | null;
  title: string | null;
  visit_status: string | null;
  job_status: string | null;
  start_at: string | null;
  end_at: string | null;
  completed_at: string | null;
  duration_minutes: number | null;
  price_override: number | string | null;
};
const VISIT =
  "jobber_visit_id, jobber_job_id, customer_name, title, visit_status, job_status, start_at, end_at, completed_at, duration_minutes, price_override";

const timeOf = (startAt: string | null): string | null =>
  startAt && hasSetTime(startAt) ? new Date(Date.parse(startAt) - 7 * 3_600_000).toISOString().slice(11, 16) : null;
const isDone = (visit: VisitRow) => Boolean(visit.completed_at) || /completed/i.test(visit.visit_status ?? "");

function minutesOf(visit: VisitRow): number {
  const whole =
    visit.start_at && visit.end_at && hasSetTime(visit.start_at) ? (Date.parse(visit.end_at) - Date.parse(visit.start_at)) / 60_000 : null;
  return usualMinutes(Math.round(whole ?? Number(visit.duration_minutes ?? 0)));
}

export type BookingChoices = {
  // "Quarterly Full Cleaning, $292.50 every 3 months. Next visit Jan 14, no time set."
  about: string;
  options: Bookable[];
  fresh: { service: string; price: number | null; minutes: number };
};

export async function loadBookingChoices(clientId: string, prices = true): Promise<BookingChoices> {
  const today = phoenixToday();
  const [jobs, visits] = await Promise.all([
    supabaseServer
      .from("jobber_jobs")
      .select("jobber_job_id, title, total, job_status, job_type, recurrence_frequency, source")
      .eq("jobber_client_id", clientId),
    supabaseServer.from("jobber_visits").select(VISIT).eq("jobber_client_id", clientId).order("start_at", { ascending: false }).limit(1000),
  ]);
  const jobRows = jobs.data ?? [];
  const visitRows = (visits.data ?? []) as VisitRow[];
  const open = new Map(jobRows.filter((job) => !isFinished(job.job_status as string | null)).map((job) => [job.jobber_job_id as string, job]));
  const priceOf = (jobId: string | null, own: number | string | null = null): number | null => {
    const price = Number(own ?? (jobId && open.get(jobId)?.total) ?? 0);
    return prices && price > 0 ? price : null;
  };

  const options: Bookable[] = visitRows
    .filter(
      (visit) =>
        !isDone(visit) &&
        visit.job_status !== "archived" &&
        open.has(visit.jobber_job_id ?? "") &&
        (!visit.start_at || phoenixDayOf(visit.start_at) >= today),
    )
    .sort((a, b) => (a.start_at ?? "").localeCompare(b.start_at ?? ""))
    .map((visit) => ({
      kind: "visit",
      id: visit.jobber_visit_id,
      service: serviceLabel(visit.title) ?? "Visit",
      day: visit.start_at ? phoenixDayOf(visit.start_at) : null,
      time: timeOf(visit.start_at),
      minutes: minutesOf(visit),
      price: priceOf(visit.jobber_job_id, visit.price_override),
    }));
  const withVisits = new Set(visitRows.map((visit) => visit.jobber_job_id));
  for (const [id, job] of open) {
    if (withVisits.has(id) || job.source !== "native") continue;
    options.unshift({
      kind: "job",
      id,
      service: serviceLabel(job.title as string | null) ?? "Visit",
      day: null,
      time: null,
      minutes: 60,
      price: priceOf(id),
    });
  }

  const done = visitRows.filter(isDone);
  const lastOneTime = done
    .map((visit) => ({ visit, job: jobRows.find((job) => job.jobber_job_id === visit.jobber_job_id) }))
    .find(({ job }) => job && !job.recurrence_frequency && !/recur/i.test((job.job_type as string | null) ?? "") && Number(job.total ?? 0) > 0);
  const plan = [...open.values()].find((job) => isFrequency(job.recurrence_frequency as string | null));
  const next = options.find((option) => option.day);
  const lastDay = done[0] && phoenixDayOf((done[0].start_at ?? done[0].completed_at)!);
  const waiting = options.find((option) => !option.day);
  const about = [
    plan &&
      `${serviceLabel(plan.title as string | null) ?? "Plan"}${prices && Number(plan.total ?? 0) > 0 ? `, ${planPrice(Number(plan.total), plan.recurrence_frequency as RecurrenceFrequency)}` : ""}.`,
    next && `${plan ? "Next visit" : `${next.service},`} ${shortDay(next.day, today)}, ${next.time ? timeLabel(next.time) : "no time set"}.`,
    !next && waiting && `${waiting.service}, no date yet.`,
    !next && !waiting && lastDay && `Last cleaned ${shortDay(lastDay, today)}. Nothing booked.`,
  ].filter(Boolean);

  return {
    about: about.join(" "),
    // The next few are plenty; a weekly plan has fifty.
    options: options.slice(0, 4),
    fresh: {
      service: done.length > 0 ? "Returning Full Cleaning" : "Initial Full Cleaning",
      price: prices && lastOneTime ? Number(lastOneTime.visit.price_override ?? lastOneTime.job!.total) : null,
      minutes: lastOneTime ? minutesOf(lastOneTime.visit) : 60,
    },
  };
}

const dayAfter = (day: string): string => new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10);

// Everyone on the schedule that day, in order; no time set comes last.
export async function loadDay(day: string): Promise<DayVisit[]> {
  const { data } = await supabaseServer
    .from("jobber_visits")
    .select(VISIT)
    .gte("start_at", `${day}T00:00:00-07:00`)
    .lt("start_at", `${dayAfter(day)}T00:00:00-07:00`);
  return ((data ?? []) as VisitRow[])
    .filter((visit) => visit.job_status !== "archived" || isDone(visit))
    .map((visit) => ({
      id: visit.jobber_visit_id,
      name: visit.customer_name ?? "Unnamed customer",
      service: serviceLabel(visit.title) ?? "Visit",
      time: timeOf(visit.start_at),
      minutes: minutesOf(visit),
    }))
    .sort((a, b) => (a.time ?? "99").localeCompare(b.time ?? "99") || a.name.localeCompare(b.name));
}

export type Booking = { day: string; time: string; minutes: number } & (
  { kind: "visit" | "job"; id: string } | { kind: "new"; service: string; price: number | null }
);

// The visit a job was just given on that day.
async function visitOf(jobId: string, day: string): Promise<string | null> {
  const { data } = await supabaseServer
    .from("jobber_visits")
    .select("jobber_visit_id")
    .eq("jobber_job_id", jobId)
    .gte("start_at", `${day}T00:00:00-07:00`)
    .lt("start_at", `${dayAfter(day)}T00:00:00-07:00`)
    .limit(1);
  return (data?.[0]?.jobber_visit_id as string | undefined) ?? null;
}

export async function bookVisit(
  clientId: string,
  booking: Booking,
  actor: NonNullable<AuditActor>,
): Promise<{ error: string } | { error: null; visitId: string }> {
  const { day, time } = booking;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(time) || day < phoenixToday()) return { error: "Pick a day that hasn't passed." };

  let visitId: string | null;
  if (booking.kind === "new") {
    const { data: customer } = await supabaseServer.from("customers").select("full_name").eq("jobber_client_id", clientId).maybeSingle();
    if (!customer) return { error: "Couldn't find this customer's record." };
    const made = await createNativeJob({
      jobberClientId: clientId,
      customerName: customer.full_name as string | null,
      title: booking.service,
      price: booking.price,
      startDate: day,
      recurrence: null,
    });
    if (!made.ok) return { error: made.error };
    await recordAuditLog({
      actor,
      action: "create",
      entityType: "job",
      entityId: made.value.jobId,
      entityLabel: `${booking.service} for ${customer.full_name ?? "a customer"}`,
      after: { customer_id: clientId, title: booking.service, price: booking.price, start_date: day, frequency: "one_time", from: "messages" },
    });
    visitId = await visitOf(made.value.jobId, day);
  } else {
    // Never trust an id from the page: it has to be this customer's.
    const mine = await loadBookingChoices(clientId);
    const option = mine.options.find((choice) => choice.kind === booking.kind && choice.id === booking.id);
    if (!option) return { error: "That visit changed since this page loaded. Refresh and try again." };
    if (option.kind === "job") {
      const { data: job } = await supabaseServer.from("jobber_jobs").select("recurrence_frequency").eq("jobber_job_id", option.id).maybeSingle();
      const edited = await editNativeJob({
        jobId: option.id,
        startDate: day,
        recurrence: (job?.recurrence_frequency as RecurrenceFrequency | null) ?? null,
        updateSchedule: true,
      });
      if (!edited.ok) return { error: edited.error };
      visitId = await visitOf(option.id, day);
    } else visitId = option.id;
  }
  if (!visitId) return { error: "The job was made, but its visit didn't save. Check it on the Jobs page." };

  // Sets the time, and starts that visit's reminders over for the new day.
  const moved = await rescheduleVisit(visitId, day, time, timePlus(time, usualMinutes(booking.minutes)));
  return moved.error ? { error: moved.error } : { error: null, visitId };
}
