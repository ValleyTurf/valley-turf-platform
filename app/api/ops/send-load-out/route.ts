// Evening load-out email: tomorrow's stops and what to load
// (lib/loadOutEmail.ts). Same run-tracking shape as the other cron routes.
import { NextResponse } from "next/server";
import { sendLoadOutEmail } from "@/lib/loadOutEmail";
import { toPhoenixDateString } from "@/lib/phoenixDate";
import { getBaseUrl } from "@/lib/baseUrl";
import { addDaysToDate } from "@/lib/loadOutFormat";
import {
  checkNotAlreadyRunning,
  completeSyncRun,
  failSyncRun,
  startSyncRun,
} from "@/lib/jobberSyncTracking";

export const dynamic = "force-dynamic";

const SYNC_TYPE = "load-out-email";

export async function GET() {
  let syncRunId: string | null = null;

  try {
    const alreadyRunning = await checkNotAlreadyRunning(SYNC_TYPE);

    if (alreadyRunning) {
      return NextResponse.json(
        { success: false, alreadyRunning: true, message: "Load-out email is already running." },
        { status: 409 }
      );
    }

    syncRunId = await startSyncRun(SYNC_TYPE);

    // Runs in the evening Phoenix time, so "tomorrow" is the next work day.
    const today = toPhoenixDateString(new Date().toISOString());
    if (!today) throw new Error("Could not work out today's date.");
    const tomorrow = addDaysToDate(today, 1);

    const result = await sendLoadOutEmail(tomorrow, await getBaseUrl());

    await completeSyncRun(SYNC_TYPE, syncRunId, {
      recordsReceived: result.stops,
      recordsSaved: result.sent,
      pagesProcessed: 1,
      throttleRetries: 0,
      metadata: { date: tomorrow, ...result },
    });

    return NextResponse.json({ success: true, date: tomorrow, ...result });
  } catch (error) {
    console.error("Load-out email failed:", error);

    const errorMessage = error instanceof Error ? error.message : "An unknown error occurred.";

    if (syncRunId) await failSyncRun(SYNC_TYPE, syncRunId, errorMessage);

    return NextResponse.json({ success: false, error: errorMessage }, { status: 500 });
  }
}
