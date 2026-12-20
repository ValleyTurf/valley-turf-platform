// Nightly mileage log: adds up yesterday's drive from the visits finished
// that day (see lib/mileageLog.ts). Same run-tracking shape as the other
// cron routes.
import { NextResponse } from "next/server";
import { generateMileageForDate } from "@/lib/mileageLog";
import { fillVisitCostsForDate } from "@/lib/autoVisitCosts";
import { toPhoenixDateString } from "@/lib/phoenixDate";
import {
  checkNotAlreadyRunning,
  completeSyncRun,
  failSyncRun,
  startSyncRun,
} from "@/lib/jobberSyncTracking";

export const dynamic = "force-dynamic";

const SYNC_TYPE = "mileage-log";

export async function GET() {
  let syncRunId: string | null = null;

  try {
    const alreadyRunning = await checkNotAlreadyRunning(SYNC_TYPE);

    if (alreadyRunning) {
      return NextResponse.json(
        {
          success: false,
          alreadyRunning: true,
          message: "Mileage log is already running.",
          lastStartedAt: alreadyRunning.lastStartedAt,
        },
        { status: 409 }
      );
    }

    syncRunId = await startSyncRun(SYNC_TYPE);

    // Runs in the morning Phoenix time, so "yesterday" is the finished day.
    const yesterday = toPhoenixDateString(new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
    if (!yesterday) throw new Error("Could not work out yesterday's date.");
    const result = await generateMileageForDate(yesterday);

    // Then fill yesterday's Fuel (from these miles) and Labor (from job
    // timers) on Log Job Costs. Never fails the mileage run.
    let costs: Awaited<ReturnType<typeof fillVisitCostsForDate>> | { error: string };
    try {
      costs = await fillVisitCostsForDate(yesterday);
    } catch (fillError) {
      costs = { error: fillError instanceof Error ? fillError.message : String(fillError) };
      console.error("Auto job costs failed:", fillError);
    }

    await completeSyncRun(SYNC_TYPE, syncRunId, {
      recordsReceived: result.status === "saved" ? result.stops : 0,
      recordsSaved: result.status === "saved" ? 1 : 0,
      pagesProcessed: 1,
      throttleRetries: 0,
      metadata: { date: yesterday, ...result, costs },
    });

    return NextResponse.json({ success: true, date: yesterday, ...result });
  } catch (error) {
    console.error("Mileage log failed:", error);

    const errorMessage =
      error instanceof Error ? error.message : "An unknown error occurred logging mileage.";

    if (syncRunId) {
      await failSyncRun(SYNC_TYPE, syncRunId, errorMessage);
    }

    return NextResponse.json({ success: false, error: errorMessage }, { status: 500 });
  }
}
