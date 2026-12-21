export const dynamic = "force-dynamic";
export const revalidate = 0;

// What-if planner (Ryan, 2026-12-20, top-10 list 14 #5): hire a tech, add
// a truck, add a service -- what it does to monthly profit and cash,
// starting from the last 3 full months of real numbers. Math in
// lib/whatIfLogic.ts, starting numbers in lib/whatIfBaseline.ts.
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/currentUser";
import { loadWhatIfBaseline } from "@/lib/whatIfBaseline";
import { toPhoenixDateString } from "@/lib/phoenixDate";
import WhatIfPlanner from "./WhatIfPlanner";

export default async function WhatIfPage() {
  const user = await getCurrentUser();
  if (!user || user.role === "staff") redirect("/revenue");

  const today = toPhoenixDateString(new Date().toISOString()) ?? new Date().toISOString().slice(0, 10);
  const baseline = await loadWhatIfBaseline(today);

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.3em] text-[#9c7a20]">Valley Turf Revival OS</p>
            <h1 className="mt-2 text-3xl font-bold sm:text-4xl">What-If Planner</h1>
            <p className="mt-2 max-w-2xl text-[#6b705c]">
              Try a decision before you make it. Starts from your real numbers for the last 3 full months; change
              any number and the results update.
            </p>
          </div>
          <Link
            href="/reports"
            className="rounded-xl border border-[#174734] px-5 py-3 text-center text-sm font-bold transition hover:bg-white"
          >
            Back to Reports
          </Link>
        </header>

        <WhatIfPlanner baseline={baseline} />
      </div>
    </main>
  );
}
