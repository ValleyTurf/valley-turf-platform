// Sends messages whose time has come (lib/scheduledMessages.ts). Every 5 minutes.

import { NextResponse } from "next/server";
import { sendDueMessages } from "@/lib/scheduledMessages";
import { supabaseServer } from "@/lib/supabase-server";
import {
  checkNotAlreadyRunning,
  completeSyncRun,
  failSyncRun,
  startSyncRun,
} from "@/lib/jobberSyncTracking";

export const dynamic = "force-dynamic";

export const maxDuration = 300;

const SYNC_TYPE = "scheduled-messages";

export async function GET() {
  let syncRunId: string | null = null;

  try {
    if (await checkNotAlreadyRunning(SYNC_TYPE)) {
      return NextResponse.json({ success: false, alreadyRunning: true }, { status: 409 });
    }

    syncRunId = await startSyncRun(SYNC_TYPE);
    const result = await sendDueMessages({ seconds: 240 });
    // 288 runs a day: a week of them is plenty to look back on.
    await supabaseServer
      .from("jobber_sync_runs")
      .delete()
      .eq("sync_type", SYNC_TYPE)
      .lt("started_at", new Date(Date.now() - 7 * 86_400_000).toISOString());

    await completeSyncRun(SYNC_TYPE, syncRunId, {
      recordsReceived: result.sent + result.held + result.failed + result.left,
      recordsSaved: result.sent,
      pagesProcessed: 1,
      throttleRetries: 0,
      metadata: { held: result.held, failed: result.failed, left: result.left },
    });

    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error("Sending scheduled messages failed:", error);
    const errorMessage = error instanceof Error ? error.message : "Sending scheduled messages failed.";
    if (syncRunId) await failSyncRun(SYNC_TYPE, syncRunId, errorMessage);
    return NextResponse.json({ success: false, error: errorMessage }, { status: 500 });
  }
}
