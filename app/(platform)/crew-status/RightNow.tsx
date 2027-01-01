// The top of the Crew page: what everyone is doing right now. Built from
// today's visits, job timers and the Timeclock. Anyone with nothing going on
// shares one line instead of each getting an empty card.
import { Badge } from "@/app/components/ui";
import { formatHoursMinutes } from "@/lib/shiftHours";
import { phoenixToday } from "@/lib/phoenixDate";
import { supabaseServer } from "@/lib/supabase-server";
import { ANY_TIME, hasSetTime } from "@/lib/visitTime";
import ForceStopTimerButton from "./ForceStopTimerButton";
import LiveElapsed from "./LiveElapsed";

type UserRow = {
  id: string;
  name: string;
  role: string;
  active: boolean;
};

type VisitRow = {
  jobber_visit_id: string;
  customer_name: string | null;
  title: string | null;
  visit_status: string | null;
  start_at: string | null;
  completed_at: string | null;
};

type AssignmentRow = {
  jobber_visit_id: string;
  assigned_user_id: string;
};

type ActiveTimerRow = {
  id: string;
  jobber_visit_id: string;
  user_id: string;
  started_at: string;
};

type TimeLogRow = {
  user_id: string;
  started_at: string;
  stopped_at: string | null;
};

function formatTime(value: string | null): string {
  if (!value) return "Unscheduled";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unscheduled";

  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Phoenix",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

// Same "{Customer} - {Service}" convention used on /schedule and /my-day
// — strip the leading customer segment so a card doesn't repeat the
// customer name twice.
function visitServiceLabel(title: string | null): string | null {
  const trimmed = (title ?? "").trim();
  if (!trimmed) return null;

  const separatorIndex = trimmed.indexOf(" - ");
  if (separatorIndex === -1) return trimmed;

  const service = trimmed.slice(separatorIndex + 3).trim();
  return service || trimmed;
}

type CrewStatus =
  | { kind: "clocked_in"; startedAt: string; visit: VisitRow }
  | { kind: "idle_next_up"; visit: VisitRow; doneCount: number; totalCount: number }
  | { kind: "finished"; totalCount: number }
  | { kind: "off" };

const BOX = "rounded-2xl border border-[#ece8dc] bg-white shadow-sm";

export default async function RightNow() {
  const todayStr = phoenixToday();
  const queryStart = `${todayStr}T00:00:00-07:00`;
  const queryEnd = `${todayStr}T23:59:59-07:00`;

  const [{ data: usersData }, { data: todayVisitsData }, { data: activeTimersData }, { data: openShiftsData }] = await Promise.all([
    supabaseServer.from("users").select("id, name, role, active").eq("active", true).neq("role", "admin").order("name", { ascending: true }),
    supabaseServer
      .from("jobber_visits")
      .select("jobber_visit_id, customer_name, title, visit_status, start_at, completed_at")
      // Exclude visits whose job was canceled/archived directly in
      // Jobber's own UI — see 051_add_job_status_to_visits.sql.
      // completed_at.not.is.null exempts a visit that already
      // happened today (see schedule/page.tsx's fuller comment): a
      // one-off job closing out and archiving in Jobber right after
      // completion shouldn't make an already-finished visit vanish
      // from today's board.
      .or("job_status.is.null,job_status.neq.archived,completed_at.not.is.null")
      .gte("start_at", queryStart)
      .lte("start_at", queryEnd)
      .order("start_at", { ascending: true }),
    supabaseServer.from("visit_time_logs").select("id, jobber_visit_id, user_id, started_at").is("stopped_at", null),
    // Clocked in on the Timeclock, whether or not a job timer is running.
    supabaseServer.from("shift_time_logs").select("user_id, clocked_in_at").is("clocked_out_at", null),
  ]);

  const crew = (usersData ?? []) as UserRow[];
  const todayVisits = (todayVisitsData ?? []) as VisitRow[];
  const activeTimers = (activeTimersData ?? []) as ActiveTimerRow[];

  const openShiftByUser = new Map(
    ((openShiftsData ?? []) as { user_id: string; clocked_in_at: string }[]).map((shift) => [shift.user_id, shift.clocked_in_at]),
  );

  const visitIds = todayVisits.map((v) => v.jobber_visit_id);
  const visitById = new Map<string, VisitRow>(todayVisits.map((v) => [v.jobber_visit_id, v]));

  // An active timer's visit might not be one of today's (a tech forgot
  // to stop the clock overnight, or the visit's own start_at doesn't
  // land in today's window) — fetch those specific visits separately so
  // the board still shows what job they're clocked into rather than
  // silently dropping the row.
  const missingActiveVisitIds = Array.from(new Set(activeTimers.map((t) => t.jobber_visit_id).filter((id) => !visitById.has(id))));

  // Same idea, but for the person, not the job: the top query only
  // pulls active users, so a stuck timer belonging to someone who's
  // since been deactivated in Team was invisible here — the timer
  // existed in visit_time_logs, but their row never rendered, so there
  // was nothing on screen to force-stop it from (confirmed live: exactly
  // this happened, two days after the fact). Fetch those users
  // separately, with no active filter, so a stuck timer is always
  // reachable regardless of whether the account is still active.
  const crewUserIds = new Set(crew.map((u) => u.id));
  const missingActiveUserIds = Array.from(
    new Set([...activeTimers.map((t) => t.user_id), ...openShiftByUser.keys()].filter((id) => !crewUserIds.has(id))),
  );

  // Finished-segment minutes already on the books for each visit that
  // currently has an active timer, so the live elapsed clock below can
  // start from "time already logged on this job" instead of 0:00 — same
  // "stop/restart keeps building, doesn't reset" fix as
  // my-day/VisitTimer.tsx, using the exact same loggedMinutesByVisit
  // shape that page computes for itself.
  const activeTimerVisitIds = Array.from(new Set(activeTimers.map((t) => t.jobber_visit_id)));

  const [{ data: assignmentsData }, { data: todayTimeLogsData }, { data: extraVisitsData }, { data: extraUsersData }, { data: priorSegmentsData }] =
    await Promise.all([
      visitIds.length > 0
        ? supabaseServer.from("visit_assignments").select("jobber_visit_id, assigned_user_id").in("jobber_visit_id", visitIds)
        : Promise.resolve({ data: [] as AssignmentRow[] }),
      supabaseServer.from("visit_time_logs").select("user_id, started_at, stopped_at").gte("started_at", queryStart).lte("started_at", queryEnd),
      missingActiveVisitIds.length > 0
        ? supabaseServer
            .from("jobber_visits")
            .select("jobber_visit_id, customer_name, title, visit_status, start_at")
            .in("jobber_visit_id", missingActiveVisitIds)
        : Promise.resolve({ data: [] as VisitRow[] }),
      missingActiveUserIds.length > 0
        ? supabaseServer.from("users").select("id, name, role, active").in("id", missingActiveUserIds)
        : Promise.resolve({ data: [] as UserRow[] }),
      activeTimerVisitIds.length > 0
        ? supabaseServer
            .from("visit_time_logs")
            .select("jobber_visit_id, started_at, stopped_at")
            .in("jobber_visit_id", activeTimerVisitIds)
            .not("stopped_at", "is", null)
        : Promise.resolve({ data: [] as { jobber_visit_id: string; started_at: string; stopped_at: string | null }[] }),
    ]);

  for (const visit of (extraVisitsData ?? []) as VisitRow[]) {
    visitById.set(visit.jobber_visit_id, visit);
  }

  for (const extraUser of (extraUsersData ?? []) as UserRow[]) {
    crew.push(extraUser);
  }

  const priorMinutesByVisit = new Map<string, number>();
  for (const log of priorSegmentsData ?? []) {
    if (!log.stopped_at) continue;

    const startMs = new Date(log.started_at).getTime();
    const stopMs = new Date(log.stopped_at).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(stopMs) || stopMs < startMs) continue;

    const minutes = (stopMs - startMs) / 60000;
    priorMinutesByVisit.set(log.jobber_visit_id, (priorMinutesByVisit.get(log.jobber_visit_id) ?? 0) + minutes);
  }

  const assignedVisitsByUser = new Map<string, VisitRow[]>();
  for (const row of (assignmentsData ?? []) as AssignmentRow[]) {
    const visit = visitById.get(row.jobber_visit_id);
    if (!visit) continue;

    if (!assignedVisitsByUser.has(row.assigned_user_id)) {
      assignedVisitsByUser.set(row.assigned_user_id, []);
    }
    assignedVisitsByUser.get(row.assigned_user_id)!.push(visit);
  }
  for (const visits of assignedVisitsByUser.values()) {
    visits.sort((a, b) => (a.start_at ?? "").localeCompare(b.start_at ?? ""));
  }

  const activeTimerByUser = new Map<string, ActiveTimerRow>();
  for (const timer of activeTimers) {
    activeTimerByUser.set(timer.user_id, timer);
  }

  // Total minutes worked so far today per user, from finished segments
  // only — a still-running segment is covered by the live LiveElapsed
  // display instead, so it isn't counted here too.
  const loggedMinutesTodayByUser = new Map<string, number>();
  for (const log of (todayTimeLogsData ?? []) as TimeLogRow[]) {
    if (!log.stopped_at) continue;

    const startMs = new Date(log.started_at).getTime();
    const stopMs = new Date(log.stopped_at).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(stopMs) || stopMs < startMs) continue;

    const minutes = (stopMs - startMs) / 60000;
    loggedMinutesTodayByUser.set(log.user_id, (loggedMinutesTodayByUser.get(log.user_id) ?? 0) + minutes);
  }

  function statusFor(userId: string): CrewStatus {
    const activeTimer = activeTimerByUser.get(userId);
    if (activeTimer) {
      const visit = visitById.get(activeTimer.jobber_visit_id);
      return {
        kind: "clocked_in",
        startedAt: activeTimer.started_at,
        visit: visit ?? {
          jobber_visit_id: activeTimer.jobber_visit_id,
          customer_name: null,
          title: null,
          visit_status: null,
          start_at: null,
          completed_at: null,
        },
      };
    }

    const assigned = assignedVisitsByUser.get(userId) ?? [];
    if (assigned.length === 0) {
      return { kind: "off" };
    }

    const remaining = assigned.filter((v) => (v.visit_status ?? "").toUpperCase() !== "COMPLETED");

    if (remaining.length === 0) {
      return { kind: "finished", totalCount: assigned.length };
    }

    return {
      kind: "idle_next_up",
      visit: remaining[0],
      doneCount: assigned.length - remaining.length,
      totalCount: assigned.length,
    };
  }

  const people = crew
    .map((user) => ({ user, status: statusFor(user.id), clockedInAt: openShiftByUser.get(user.id) ?? null }))
    .sort((a, b) => a.user.name.localeCompare(b.user.name));
  const busy = people.filter((person) => person.status.kind !== "off" || person.clockedInAt);
  const quiet = people.filter((person) => !busy.includes(person)).map((person) => person.user.name.split(" ")[0]);

  return (
    <section className="space-y-2">
      {busy.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {busy.map(({ user, status, clockedInAt }) => {
            const logged = loggedMinutesTodayByUser.get(user.id) ?? 0;
            const visit = status.kind === "clocked_in" || status.kind === "idle_next_up" ? status.visit : null;
            const service = visitServiceLabel(visit?.title ?? null);
            const note = [
              clockedInAt && `Clocked in at ${formatTime(clockedInAt)}`,
              status.kind === "idle_next_up" && `${status.doneCount} of ${status.totalCount} stops done`,
              status.kind === "finished" && (status.totalCount === 1 ? "1 stop done" : `All ${status.totalCount} stops done`),
              logged > 0 && `${formatHoursMinutes(logged)} on jobs today`,
            ].filter(Boolean);

            return (
              <article key={user.id} className={`${BOX} min-w-0 px-4 py-3`}>
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-base font-bold">{user.name}</p>
                  {status.kind === "clocked_in" ? (
                    <Badge tone="good">On a job</Badge>
                  ) : clockedInAt ? (
                    <Badge tone="good">Clocked in</Badge>
                  ) : status.kind === "finished" ? (
                    <Badge tone="neutral">Done for the day</Badge>
                  ) : (
                    <Badge tone="warn">Not started</Badge>
                  )}
                </div>
                {visit && (
                  <p className="mt-1 truncate text-sm">
                    {status.kind === "idle_next_up" && `Next, ${hasSetTime(visit.start_at) ? formatTime(visit.start_at) : ANY_TIME}: `}
                    <b>{visit.customer_name || "Unnamed Customer"}</b>
                    <span className="text-[#6b705c]">
                      {service && `, ${service}`}
                    </span>
                  </p>
                )}
                {status.kind === "clocked_in" && (
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="text-xl font-bold">
                      <LiveElapsed startedAt={status.startedAt} priorMinutes={priorMinutesByVisit.get(status.visit.jobber_visit_id) ?? 0} />
                    </span>
                    <ForceStopTimerButton userId={user.id} userName={user.name} />
                  </div>
                )}
                {note.length > 0 && <p className="mt-1 text-xs text-[#6b705c]">{note.join(", ")}</p>}
                {!user.active && <p className="mt-1 text-xs font-bold text-red-700">This account is turned off but still has a clock running</p>}
              </article>
            );
          })}
        </div>
      )}
      {quiet.length > 0 && (
        <p className={`${BOX} px-4 py-2.5 text-sm text-[#6b705c]`}>
          <b className="text-[#174734]">Nothing scheduled today:</b> {quiet.join(", ")}
        </p>
      )}
    </section>
  );
}
