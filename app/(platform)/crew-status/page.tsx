export const dynamic = "force-dynamic";
export const revalidate = 0;

// Crew: who's working right now, and everyone's hours, pay, tips and visits.
// Replaces Crew Status, Timecards and Team Performance (Ryan, 2027-01-01).
// Manager+ only: lib/permissionRules.ts's MANAGER_PLUS_PREFIXES blocks staff
// in proxy.ts, and it's checked again here.
import { Suspense } from "react";
import { redirect } from "next/navigation";
import Link from "@/app/components/Link";
import { PageHeader, PageShell, buttonClass } from "@/app/components/ui";
import { ChevronDownIcon } from "@/app/components/icons";
import { parseCrewRange } from "@/lib/crewRange";
import { getCurrentUser } from "@/lib/currentUser";
import { payPeriodExclusiveEndDate } from "@/lib/payPeriods";
import { phoenixToday } from "@/lib/phoenixDate";
import { supabaseServer } from "@/lib/supabase-server";
import AddHours from "./AddHours";
import AutoRefresh from "./AutoRefresh";
import HoursAndPay from "./HoursAndPay";
import RightNow from "./RightNow";

const MENU = "block px-4 py-2.5 text-sm font-semibold hover:bg-[#faf9f4]";

export default async function CrewPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const user = await getCurrentUser();
  if (!user || user.role === "staff") redirect("/my-day");

  const range = parseCrewRange((await searchParams).period, phoenixToday());
  const { data: people } = await supabaseServer.from("users").select("id, name").eq("active", true).order("name");

  return (
    <PageShell>
      <AutoRefresh />
      <PageHeader
        kicker="Operations"
        title="Crew"
        actions={
          <>
            <AddHours people={(people ?? []) as { id: string; name: string }[]} today={phoenixToday()} />
            <details className="relative">
              <summary className={`${buttonClass("secondary")} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
                More <ChevronDownIcon size={16} />
              </summary>
              <div className="absolute right-0 z-20 mt-2 w-52 overflow-hidden rounded-xl border border-[#ece8dc] bg-white py-1 shadow-lg">
                <a href={`/api/timecards/export?start=${range.startDate}&end=${payPeriodExclusiveEndDate(range)}`} className={MENU}>
                  Export CSV
                </a>
                <Link href="/timecards/tips" className={MENU}>
                  Tips by Year
                </Link>
                <Link href="/timeclock" className={MENU}>
                  My Timeclock
                </Link>
              </div>
            </details>
          </>
        }
      />
      <Suspense fallback={<div className="h-12 rounded-2xl bg-white shadow-sm" />}>
        <RightNow />
      </Suspense>
      <Suspense key={range.value} fallback={<div className="h-64 rounded-2xl bg-white shadow-sm" />}>
        <HoursAndPay range={range} />
      </Suspense>
    </PageShell>
  );
}
