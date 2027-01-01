// The Payroll box on the Crew page: what goes to Gusto for one pay period,
// and anything that would make it wrong (Ryan, 2027-01-01). Opened by the
// Payroll button, so its reads cost nothing the rest of the time.
import type { ReactNode } from "react";
import Link from "@/app/components/Link";
import { buttonClass } from "@/app/components/ui";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { formatCurrencyPrecise } from "@/lib/format";
import { formatPayPeriodLabel, getPreviousPayPeriod, payPeriodQueryRange, type PayPeriod } from "@/lib/payPeriods";
import { payrollPerson, weekStart } from "@/lib/payrollLogic";
import { phoenixDayOf, phoenixToday } from "@/lib/phoenixDate";
import { segmentMinutes } from "@/lib/shiftHours";
import { shortDay } from "@/lib/shortDay";
import { supabaseServer } from "@/lib/supabase-server";
import { rateOn } from "@/lib/laborRateHistory";
import { getPastRates } from "@/lib/payRates";
import { getTipsForPayroll } from "@/lib/tips";
import PayrollTable from "./PayrollTable";

type Person = { id: string; name: string; role: string; hourly_rate: number | string | null };
type Shift = { id: string; user_id: string; clocked_in_at: string; clocked_out_at: string | null };

function Check({ ok = false, children, action }: { ok?: boolean; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center gap-2.5 border-t border-[#eee9dc] px-4 py-2.5 text-sm">
      <span className={`h-[9px] w-[9px] shrink-0 rounded-full ${ok ? "bg-[#16a34a]" : "bg-[#d4af37]"}`} />
      <span className="min-w-0">{children}</span>
      {action && <span className="ml-auto shrink-0">{action}</span>}
    </div>
  );
}

const firstNames = (people: { name: string }[]) => people.map((person) => person.name.split(" ")[0]).join(", ");

export default async function PayrollBox({ period }: { period: PayPeriod }) {
  const today = phoenixToday();
  const [{ data: peopleData, error }, shiftResult, tips, pastRates] = await Promise.all([
    supabaseServer.from("users").select("id, name, role, hourly_rate").order("name"),
    // From the Sunday before, for overtime.
    fetchAllRows<Shift>((from, to) =>
      supabaseServer
        .from("shift_time_logs")
        .select("id, user_id, clocked_in_at, clocked_out_at")
        .gte("clocked_in_at", `${weekStart(period.startDate)}T00:00:00-07:00`)
        .lt("clocked_in_at", payPeriodQueryRange(period).queryEnd)
        .order("clocked_in_at")
        .order("id")
        .range(from, to),
    ),
    getTipsForPayroll(period.startDate, period.endDate),
    getPastRates(),
  ]);
  const problem = error ?? shiftResult.error;
  if (problem) throw new Error(`Couldn't load payroll: ${problem.message}`);

  const people = (peopleData ?? []) as Person[];
  const shifts = shiftResult.data.map((shift) => ({ ...shift, day: phoenixDayOf(shift.clocked_in_at) }));
  const lines = people
    .map((person) => {
      const rate = person.hourly_rate == null ? null : Number(person.hourly_rate);
      return payrollPerson(
        { id: person.id, name: person.name, owner: person.role === "admin", rate: rateOn(rate, pastRates.get(person.id), period.endDate) },
        shifts
          .filter((shift) => shift.user_id === person.id && shift.clocked_out_at)
          .map((shift) => ({
            day: shift.day,
            rate: rateOn(rate, pastRates.get(person.id), shift.day),
            minutes: segmentMinutes({ clockedInAt: shift.clocked_in_at, clockedOutAt: shift.clocked_out_at }),
          })),
        Array.from(tips.byUser.get(person.id)?.values() ?? []).reduce((total, tip) => total + tip.amount, 0),
        period,
      );
    })
    .filter((line) => line.regular > 0 || line.overtime > 0 || line.tips > 0);

  const stillOn = people.filter((person) =>
    shifts.some((shift) => shift.user_id === person.id && !shift.clocked_out_at && shift.day >= period.startDate),
  );
  const noRate = lines.filter((line) => line.include && line.rates.length === 0 && line.regular > 0);
  const earlier = getPreviousPayPeriod(period);

  return (
    <section className="overflow-hidden rounded-2xl border-2 border-[#174734] bg-white shadow-sm">
      <PayrollTable
        label={formatPayPeriodLabel(period)}
        fileName={`payroll-${period.startDate}-to-${period.endDate}.csv`}
        closeHref={`/crew-status?period=${period.startDate}`}
        lines={lines}
      >
        {period.endDate >= today && (
          <Check
            action={
              <Link href={`/crew-status?period=${earlier.startDate}&payroll=1`} className={buttonClass("secondary", "sm")}>
                Go to {shortDay(earlier.startDate, today)}
              </Link>
            }
          >
            This pay period isn&apos;t over until the end of {shortDay(period.endDate, today)}
          </Check>
        )}
        {tips.nobodyCount > 0 && (
          <Check
            action={
              <Link href={`/timecards/tips?year=${period.startDate.slice(0, 4)}`} className={buttonClass("secondary", "sm")}>
                Pick Who
              </Link>
            }
          >
            {tips.nobodyCount === 1 ? "1 tip" : `${tips.nobodyCount} tips`}, {formatCurrencyPrecise(tips.nobodyTotal)},{" "}
            {tips.nobodyCount === 1 ? "has" : "have"} nobody&apos;s name on {tips.nobodyCount === 1 ? "it" : "them"}
          </Check>
        )}
        {noRate.length > 0 && <Check>No hourly rate for {firstNames(noRate)}. Set it in Settings, Team.</Check>}
        {stillOn.length > 0 ? (
          <Check>Still clocked in: {firstNames(stillOn)}. Those hours aren&apos;t counted yet.</Check>
        ) : (
          <Check ok>Everyone is clocked out</Check>
        )}
      </PayrollTable>
    </section>
  );
}
