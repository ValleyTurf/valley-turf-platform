// Google Maps rankings (lib/mapRankings.ts). Runs weekly and scans whatever
// is about a month old. Same run-tracking shape as the other cron routes.
import { NextResponse } from "next/server";
import { runDueScans } from "@/lib/mapRankings";
import {
  checkNotAlreadyRunning,
  completeSyncRun,
  failSyncRun,
  startSyncRun,
} from "@/lib/jobberSyncTracking";

export const dynamic = "force-dynamic";
// Up to 6 searches on 2 maps.
export const maxDuration = 300;

const SYNC_TYPE = "map-rankings";

export async function GET() {
  let syncRunId: string | null = null;

  try {
    if (await checkNotAlreadyRunning(SYNC_TYPE)) {
      return NextResponse.json({ success: false, alreadyRunning: true }, { status: 409 });
    }

    syncRunId = await startSyncRun(SYNC_TYPE);
    const result = await runDueScans();

    await completeSyncRun(SYNC_TYPE, syncRunId, {
      recordsReceived: result.scanned + result.errors.length,
      recordsSaved: result.scanned,
      pagesProcessed: 1,
      throttleRetries: 0,
      metadata: { errors: result.errors.slice(0, 10) },
    });

    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error("Map rankings scan failed:", error);
    const errorMessage = error instanceof Error ? error.message : "Map rankings scan failed.";
    if (syncRunId) await failSyncRun(SYNC_TYPE, syncRunId, errorMessage);
    return NextResponse.json({ success: false, error: errorMessage }, { status: 500 });
  }
}
