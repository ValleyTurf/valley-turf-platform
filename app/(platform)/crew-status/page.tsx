export const dynamic = "force-dynamic";
export const revalidate = 0;

// Crew: who's working right now, and everyone's hours, pay, tips and visits.
// Replaces Crew Status, Timecards and Team Performance (Ryan, 2027-01-01).
// Manager+ only: lib/accessRules.ts blocks staff
// in proxy.ts, and it's checked again here.
import { Suspense } from "react";
import Link from "@/app/components/Link";
import { PageHeader, PageShell, buttonClass } from "@/app/components/ui";
import { ChevronDownIcon } from "@/app/components/icons";
import { parseCrewRange } from "@/lib/crewRange";
import { getAccess } from "@/lib/access";
import { getCurrentPayPeriod, getPreviousPayPeriod, payPeriodExclusiveEndDate } from "@/lib/payPeriods";
import { phoenixToday } from "@/lib/phoenixDate";
import { supabaseServer } from "@/lib/supabase-server";
import AddHours from "./AddHours";
import AutoRefresh from "./AutoRefresh";
import HoursAndPay from "./HoursAndPay";
import PayrollBox from "./PayrollBox";
import RightNow from "./RightNow";

const MENU = "block px-4 py-2.5 text-sm font-semibold hover:bg-[#faf9f4]";

export default async function CrewPage({ searchParams }: { searchParams: Promise<{ period?: string; payroll?: string }> }) {
  const { can } = await getAccess();
  const pay = can("show_pay");

  const params = await searchParams;
  const range = parseCrewRange(params.period, phoenixToday());
  // Payroll is for a pay period; from any other dates it opens the last one.
  const payPeriod = range.isPayPeriod ? range : getPreviousPayPeriod(getCurrentPayPeriod());
  const payrollOpen = pay && params.payroll === "1" && range.isPayPeriod;
  const { data: people } = await supabaseServer.from("users").select("id, name").eq("active", true).order("name");

  return (
    <PageShell>
      <AutoRefresh />
      <PageHeader
        kicker="Operations"
        title="Crew"
        actions={
          <>
            {pay && (
              <Link
                href={`/crew-status?period=${payPeriod.startDate}${payrollOpen ? "" : "&payroll=1"}`}
                scroll={false}
                className={buttonClass("primary")}
              >
                Payroll
              </Link>
            )}
            {can("crew_timeclock") && <AddHours people={(people ?? []) as { id: string; name: string }[]} today={phoenixToday()} />}
            <details className="relative">
              <summary className={`${buttonClass("secondary")} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
                More <ChevronDownIcon size={16} />
              </summary>
              <div className="absolute right-0 z-20 mt-2 w-52 overflow-hidden rounded-xl border border-[#ece8dc] bg-white py-1 shadow-lg">
                {pay && (
                  <>
                    <a href={`/api/timecards/export?start=${range.startDate}&end=${payPeriodExclusiveEndDate(range)}`} className={MENU}>
                      Export CSV
                    </a>
                    <Link href="/timecards/tips" className={MENU}>
                      Tips by Year
                    </Link>
                  </>
                )}
                <Link href="/timeclock" className={MENU}>
                  My Timeclock
                </Link>
              </div>
            </details>
          </>
        }
      />
      {payrollOpen && (
        <Suspense key={`payroll-${range.value}`} fallback={<div className="h-64 rounded-2xl border-2 border-[#174734] bg-white shadow-sm" />}>
          <PayrollBox period={range} />
        </Suspense>
      )}
      <Suspense fallback={<div className="h-12 rounded-2xl bg-white shadow-sm" />}>
        <RightNow />
      </Suspense>
      {pay && (
        <Suspense key={range.value} fallback={<div className="h-64 rounded-2xl bg-white shadow-sm" />}>
          <HoursAndPay range={range} payroll={payrollOpen} />
        </Suspense>
      )}
    </PageShell>
  );
}
