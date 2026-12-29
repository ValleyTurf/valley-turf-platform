// New job photos and documents to Google Drive, nightly (lib/fileCopy.ts).
import { NextResponse } from "next/server";
import { copyFiles } from "@/lib/fileCopy";
import {
  checkNotAlreadyRunning,
  completeSyncRun,
  failSyncRun,
  startSyncRun,
} from "@/lib/jobberSyncTracking";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const SYNC_TYPE = "copy-files";

export async function GET() {
  let syncRunId: string | null = null;

  try {
    if (await checkNotAlreadyRunning(SYNC_TYPE)) {
      return NextResponse.json({ success: false, alreadyRunning: true }, { status: 409 });
    }

    syncRunId = await startSyncRun(SYNC_TYPE);
    const result = await copyFiles({ seconds: 220, limit: 1000 });
    if (result.error) throw new Error(result.error);

    await completeSyncRun(SYNC_TYPE, syncRunId, {
      recordsReceived: result.copied + result.failed.length,
      recordsSaved: result.copied,
      pagesProcessed: 1,
      throttleRetries: 0,
      metadata: { connected: result.connected, failed: result.failed.slice(0, 10) },
    });

    return NextResponse.json({ success: true, ...result, failed: result.failed.length });
  } catch (error) {
    console.error("Copying files to Google Drive failed:", error);
    const errorMessage = error instanceof Error ? error.message : "Copying files failed.";
    if (syncRunId) await failSyncRun(SYNC_TYPE, syncRunId, errorMessage);
    return NextResponse.json({ success: false, error: errorMessage }, { status: 500 });
  }
}
