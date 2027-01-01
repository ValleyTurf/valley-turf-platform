// Hours, pay, tips and visits for everyone who had any in the dates chosen.
// Hours and pay come from the Timeclock (shift_time_logs), which is what
// people are paid on; visits are the ones each
// person is assigned on the Schedule, and time per visit is from job timers
// (visit_time_logs). Pay is hours times hourly rate, with time and a half
// past 40 hours in a week, the same as the Payroll box; tips are kept apart.
import type { CSSProperties } from "react";
import { Chevron } from "@/app/components/Cards";
import Link from "@/app/components/Link";
import { Badge } from "@/app/components/ui";
import { CREW_RANGES, daysIn, type CrewRange } from "@/lib/crewRange";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { formatCurrencyPrecise } from "@/lib/format";
import {
  formatPayPeriodLabel,
  getCurrentPayPeriod,
  getNextPayPeriod,
  getPreviousPayPeriod,
  getPreviousPayPeriods,
  payPeriodQueryRange,
  type PayPeriod,
} from "@/lib/payPeriods";
import { phoenixDayOf, phoenixToday } from "@/lib/phoenixDate";
import { payrollPerson, weekStart } from "@/lib/payrollLogic";
import { formatHoursMinutes, segmentMinutes } from "@/lib/shiftHours";
import { shortDay } from "@/lib/shortDay";
import { supabaseServer } from "@/lib/supabase-server";
import { getCrewVisits } from "@/lib/teamPerformance";
import { rateOn } from "@/lib/laborRateHistory";
import { getPastRates } from "@/lib/payRates";
import { getTipsByUserAndDay } from "@/lib/tips";
import ClockIns, { type ClockIn } from "./ClockIns";
import PeriodPicker from "./PeriodPicker";

type Person = { id: string; name: string; active: boolean; hourly_rate: number | string | null };
type Shift = { id: string; user_id: string; clocked_in_at: string; clocked_out_at: string | null; notes: string | null; edited_by: string | null };

const EARLIER_PERIODS = 6;
// A job timer over 12 hours was left running by mistake, so it isn't in the average.
const FORGOTTEN_TIMER = 12 * 60;

// 24-hour HH:MM in Phoenix, what <input type="time"> expects.
const clock = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "America/Phoenix", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));
const samePeriod = (a: PayPeriod, b: PayPeriod) => a.startDate === b.startDate;
const dash = <span className="text-[#b9b4a4]">-</span>;

export default async function HoursAndPay({ range, payroll }: { range: CrewRange; payroll: boolean }) {
  const extra = payroll ? "&payroll=1" : "";
  const today = phoenixToday();
  const { queryEnd } = payPeriodQueryRange(range);
  const [{ data: peopleData, error: peopleError }, shiftResult, tipsByUser, visitsByUser, pastRates] = await Promise.all([
    supabaseServer.from("users").select("id, name, active, hourly_rate").order("name"),
    fetchAllRows<Shift>((from, to) =>
      supabaseServer
        .from("shift_time_logs")
        .select("id, user_id, clocked_in_at, clocked_out_at, notes, edited_by")
        // From the Sunday before, for overtime.
        .gte("clocked_in_at", `${weekStart(range.startDate)}T00:00:00-07:00`)
        .lt("clocked_in_at", queryEnd)
        .order("clocked_in_at")
        .order("id")
        .range(from, to),
    ),
    getTipsByUserAndDay(range.startDate, range.endDate),
    getCrewVisits(range.startDate, range.endDate < today ? range.endDate : today),
    getPastRates(),
  ]);
  const problem = peopleError ?? shiftResult.error;
  if (problem) throw new Error(`Couldn't load hours: ${problem.message}`);

  const days = range.isPayPeriod ? daysIn(range) : [];

  const rows = ((peopleData ?? []) as Person[]).map((person) => {
    const sinceSunday = shiftResult.data.filter((shift) => shift.user_id === person.id);
    const shifts = sinceSunday.filter((shift) => phoenixDayOf(shift.clocked_in_at) >= range.startDate);
    const rate = person.hourly_rate == null ? null : Number(person.hourly_rate);
    // Anyone still clocked in isn't counted until they clock out.
    const worked = sinceSunday
      .filter((shift) => shift.clocked_out_at)
      .map((shift) => ({
        day: phoenixDayOf(shift.clocked_in_at),
        rate: rateOn(rate, pastRates.get(person.id), phoenixDayOf(shift.clocked_in_at)),
        minutes: segmentMinutes({ clockedInAt: shift.clocked_in_at, clockedOutAt: shift.clocked_out_at }),
      }));
    const closed = worked.filter((shift) => shift.day >= range.startDate);
    const minutes = closed.reduce((total, shift) => total + shift.minutes, 0);
    const tips = Array.from(tipsByUser.get(person.id) ?? [])
      .map(([day, tip]) => ({ day, amount: tip.amount, jobs: tip.jobs.map((job) => job.jobNumber ?? "job") }))
      .sort((a, b) => b.day.localeCompare(a.day));
    const visits = visitsByUser.get(person.id) ?? [];
    const timed = visits.filter((visit) => visit.minutes !== null && visit.minutes <= FORGOTTEN_TIMER);

    return {
      person,
      minutes,
      dayMinutes: new Map(days.map((day) => [day, closed.reduce((total, shift) => total + (shift.day === day ? shift.minutes : 0), 0)])),
      pay: rate === null ? null : payrollPerson({ id: person.id, name: person.name, owner: false, rate }, worked, 0, range).total,
      tips,
      tipTotal: tips.reduce((total, tip) => total + tip.amount, 0),
      visitList: visits,
      visits: visits.length,
      timed: timed.length,
      visitMinutes: timed.reduce((total, visit) => total + (visit.minutes ?? 0), 0),
      open: shifts.some((shift) => !shift.clocked_out_at),
      clockIns: shifts.reverse().map((shift): ClockIn => ({
        id: shift.id,
        person: person.name,
        day: phoenixDayOf(shift.clocked_in_at),
        dayLabel: shortDay(phoenixDayOf(shift.clocked_in_at), today),
        from: clock(shift.clocked_in_at),
        to: shift.clocked_out_at ? clock(shift.clocked_out_at) : null,
        minutes: segmentMinutes({ clockedInAt: shift.clocked_in_at, clockedOutAt: shift.clocked_out_at }),
        notes: shift.notes,
        corrected: Boolean(shift.edited_by),
      })),
    };
  });
  const shown = rows.filter((row) => row.clockIns.length > 0 || row.tips.length > 0 || row.visits > 0);
  const nothing = rows.filter((row) => row.person.active && !shown.includes(row)).map((row) => row.person.name.split(" ")[0]);
  const total = (pick: (row: (typeof rows)[number]) => number) => shown.reduce((sum, row) => sum + pick(row), 0);

  const current = getCurrentPayPeriod();
  const periods = [current, ...getPreviousPayPeriods(current, EARLIER_PERIODS)];
  if (range.isPayPeriod && !periods.some((period) => samePeriod(period, range))) periods.push(range);

  const grid = {
    "--plain": "minmax(0,1.6fr) repeat(5, minmax(0,1fr)) 16px",
    "--days": `minmax(120px,1.5fr) repeat(${days.length}, minmax(25px,1fr)) 74px 82px 74px 48px 64px 16px`,
  } as CSSProperties;
  const ROW = `grid grid-cols-[minmax(0,1fr)_auto_16px] items-center gap-x-2 px-4 tabular-nums lg:[grid-template-columns:var(--plain)] ${days.length ? "min-[88rem]:gap-x-0.5 min-[88rem]:[grid-template-columns:var(--days)]" : ""}`;
  const DAY = "hidden text-center text-[13px] min-[88rem]:block";
  const WIDE = "hidden text-right lg:block";
  const arrow = "flex h-9 w-9 items-center justify-center rounded-xl border border-[#d9d4c6] bg-white font-bold hover:border-[#174734]";

  return (
    <section className="overflow-hidden rounded-2xl border border-[#ece8dc] bg-white shadow-sm" style={grid}>
      <div className="flex flex-wrap items-center gap-2 px-4 py-3">
        <h2 className="w-full text-lg font-bold sm:mr-auto sm:w-auto">Hours and Pay</h2>
        {range.isPayPeriod && (
          <Link href={`/crew-status?period=${getPreviousPayPeriod(range).startDate}${extra}`} className={arrow} aria-label="Earlier pay period">
            &lt;
          </Link>
        )}
        <PeriodPicker
          value={range.value}
          periods={periods.map((period) => ({ value: period.startDate, label: formatPayPeriodLabel(period) }))}
          ranges={CREW_RANGES.map((option) => ({ ...option }))}
          extra={extra}
        />
        {range.isPayPeriod && (
          <Link href={`/crew-status?period=${getNextPayPeriod(range).startDate}${extra}`} className={arrow} aria-label="Later pay period">
            &gt;
          </Link>
        )}
      </div>

      {shown.length === 0 ? (
        <p className="border-t border-[#eee9dc] px-4 py-5 text-sm text-[#6b705c]">No hours, tips or visits yet.</p>
      ) : (
        <>
          <div
            className={`${ROW} hidden border-t border-[#eee9dc] bg-[#f7f6f1] py-2 text-[11px] font-bold uppercase tracking-[0.05em] text-[#6b705c] lg:grid`}
          >
            <span>Person</span>
            {days.map((day) => (
              <span key={day} className={DAY}>
                {Number(day.slice(8))}
              </span>
            ))}
            <span className="text-right">Hours</span>
            <span className="text-right">Pay</span>
            <span className="text-right">Tips</span>
            <span className="text-right">Visits</span>
            <span className="text-right">Avg Visit</span>
            <span />
          </div>

          {shown.map((row) => (
            <details key={row.person.id} className="group border-t border-[#eee9dc]">
              <summary className={`${ROW} cursor-pointer list-none py-2.5 text-sm hover:bg-[#fbfaf6] [&::-webkit-details-marker]:hidden`}>
                <span className="min-w-0">
                  <b>{row.person.name}</b> {row.open && <Badge tone="good">On</Badge>}
                  {!row.person.active && <span className="text-xs text-[#6b705c]"> (inactive)</span>}
                  {/* Phone: the columns that don't fit. */}
                  <span className="block text-xs text-[#6b705c] lg:hidden">
                    {[
                      formatHoursMinutes(row.minutes),
                      row.tipTotal > 0 && `${formatCurrencyPrecise(row.tipTotal)} tips`,
                      row.visits > 0 && `${row.visits} ${row.visits === 1 ? "visit" : "visits"}`,
                      row.timed > 0 && `${formatHoursMinutes(row.visitMinutes / row.timed)} each`,
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                </span>
                {days.map((day) => (
                  <span key={day} className={`${DAY} text-[#6b705c]`}>
                    {row.dayMinutes.get(day) ? (row.dayMinutes.get(day)! / 60).toFixed(1) : ""}
                  </span>
                ))}
                <b className={WIDE}>{row.minutes > 0 ? formatHoursMinutes(row.minutes) : dash}</b>
                <b className="text-right">{row.pay ? formatCurrencyPrecise(row.pay) : dash}</b>
                <b className={`${WIDE} text-[#166534]`}>{row.tipTotal > 0 ? formatCurrencyPrecise(row.tipTotal) : dash}</b>
                <span className={WIDE}>{row.visits || dash}</span>
                <span className={WIDE}>{row.timed ? formatHoursMinutes(row.visitMinutes / row.timed) : dash}</span>
                <Chevron className="group-open:rotate-180" />
              </summary>

              <div className="grid gap-x-8 gap-y-4 border-t border-[#eee9dc] bg-[#f7f6f1] px-4 py-3 lg:grid-cols-2 min-[88rem]:grid-cols-[5fr_5fr_3fr]">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-[#9c7a20]">Clock-ins</h3>
                  {row.clockIns.length ? <ClockIns rows={row.clockIns} /> : <p className="mt-1 text-sm text-[#6b705c]">None.</p>}
                </div>
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-[#9c7a20]">Visits</h3>
                  {row.visits === 0 && <p className="mt-1 text-sm text-[#6b705c]">None.</p>}
                  {Array.from(new Set(row.visitList.map((visit) => visit.day))).map((day) => {
                    const onDay = row.visitList.filter((visit) => visit.day === day);
                    return (
                      <p key={day} className="flex gap-3 border-b border-[#e9e4d6] py-1.5 text-[13px] last:border-0">
                        <b className="w-14 shrink-0">{shortDay(day, today)}</b>
                        <span className="min-w-0 flex-1">
                          {onDay.map((visit, index) => (
                            <span key={visit.id} title={visit.title ?? undefined}>
                              {index > 0 && ", "}
                              {visit.customer}
                              {visit.minutes !== null && (
                                <span className="text-[#6b705c]">
                                  {" "}
                                  {visit.minutes > FORGOTTEN_TIMER ? "(timer left on)" : formatHoursMinutes(visit.minutes)}
                                </span>
                              )}
                            </span>
                          ))}
                        </span>
                        <b>{onDay.length}</b>
                      </p>
                    );
                  })}
                </div>
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-[#9c7a20]">Tips</h3>
                  {row.tips.length === 0 && <p className="mt-1 text-sm text-[#6b705c]">None.</p>}
                  {row.tips.map((tip) => (
                    <p key={tip.day} className="flex items-center gap-3 border-b border-[#e9e4d6] py-1.5 text-sm last:border-0">
                      <b className="w-14 shrink-0 text-[13px]">{shortDay(tip.day, today)}</b>
                      <span className="min-w-0 truncate text-[13px] text-[#6b705c]">
                        {tip.jobs.length === 1 ? "Job" : "Jobs"} {tip.jobs.join(", ")}
                      </span>
                      <b className="ml-auto">{formatCurrencyPrecise(tip.amount)}</b>
                    </p>
                  ))}
                </div>
              </div>
            </details>
          ))}

          {shown.length > 1 && (
            <div className={`${ROW} border-t border-[#eee9dc] bg-[#f7f6f1] py-2.5 text-sm font-bold`}>
              <span>
                Everyone
                <span className="block text-xs font-normal text-[#6b705c] lg:hidden">
                  {formatHoursMinutes(total((row) => row.minutes))}, {formatCurrencyPrecise(total((row) => row.tipTotal))} tips
                </span>
              </span>
              {days.map((day) => (
                <span key={day} className={DAY} />
              ))}
              <span className={WIDE}>{formatHoursMinutes(total((row) => row.minutes))}</span>
              <span className="text-right">{formatCurrencyPrecise(total((row) => row.pay ?? 0))}</span>
              <span className={`${WIDE} text-[#166534]`}>{formatCurrencyPrecise(total((row) => row.tipTotal))}</span>
              <span className={WIDE}>{total((row) => row.visits) || dash}</span>
              <span className={WIDE}>
                {total((row) => row.timed) ? formatHoursMinutes(total((row) => row.visitMinutes) / total((row) => row.timed)) : dash}
              </span>
              <span />
            </div>
          )}
        </>
      )}
      {nothing.length > 0 && shown.length > 0 && (
        <p className="border-t border-[#eee9dc] px-4 py-2 text-xs text-[#6b705c]">No hours, tips or visits: {nothing.join(", ")}</p>
      )}
    </section>
  );
}
