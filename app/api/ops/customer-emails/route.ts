// Customer emails from Gmail (lib/gmail.ts). Runs every 10 minutes for every
// mailbox brought in at Settings > Customer Emails.
import { NextResponse } from "next/server";
import { checkMailboxes } from "@/lib/gmail";
import { supabaseServer } from "@/lib/supabase-server";
import {
  checkNotAlreadyRunning,
  completeSyncRun,
  failSyncRun,
  startSyncRun,
} from "@/lib/jobberSyncTracking";

export const dynamic = "force-dynamic";
// About 70 searches for each mailbox.
export const maxDuration = 300;

const SYNC_TYPE = "customer-emails";

export async function GET() {
  let syncRunId: string | null = null;

  try {
    if (await checkNotAlreadyRunning(SYNC_TYPE)) {
      return NextResponse.json({ success: false, alreadyRunning: true }, { status: 409 });
    }

    syncRunId = await startSyncRun(SYNC_TYPE);
    const result = await checkMailboxes();
    // 144 runs a day: a week of them is plenty to look back on.
    await supabaseServer
      .from("jobber_sync_runs")
      .delete()
      .eq("sync_type", SYNC_TYPE)
      .lt("started_at", new Date(Date.now() - 7 * 86_400_000).toISOString());

    await completeSyncRun(SYNC_TYPE, syncRunId, {
      recordsReceived: result.saved + result.errors.length,
      recordsSaved: result.saved,
      pagesProcessed: 1,
      throttleRetries: 0,
      metadata: { errors: result.errors.slice(0, 10) },
    });

    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error("Customer email check failed:", error);
    const errorMessage = error instanceof Error ? error.message : "Customer email check failed.";
    if (syncRunId) await failSyncRun(SYNC_TYPE, syncRunId, errorMessage);
    return NextResponse.json({ success: false, error: errorMessage }, { status: 500 });
  }
}
