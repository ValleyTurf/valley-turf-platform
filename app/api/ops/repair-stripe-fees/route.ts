// Daily check on Stripe: card disputes (lib/disputes.ts), and a repair of
// Stripe processing fees missing on native payments (see
// lib/stripeFeeRepair.ts). Can also be opened in the browser by a signed-in
// admin to run it right away.
import { NextResponse } from "next/server";
import { repairMissingStripeFees } from "@/lib/stripeFeeRepair";
import { checkDisputes } from "@/lib/disputes";
import {
  checkNotAlreadyRunning,
  completeSyncRun,
  failSyncRun,
  startSyncRun,
} from "@/lib/jobberSyncTracking";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const SYNC_TYPE = "stripe-fee-repair";

export async function GET() {
  let syncRunId: string | null = null;

  try {
    const alreadyRunning = await checkNotAlreadyRunning(SYNC_TYPE);

    if (alreadyRunning) {
      return NextResponse.json(
        {
          success: false,
          alreadyRunning: true,
          message: "Stripe fee repair is already running.",
          lastStartedAt: alreadyRunning.lastStartedAt,
        },
        { status: 409 }
      );
    }

    syncRunId = await startSyncRun(SYNC_TYPE);

    const result = await repairMissingStripeFees();

    // Same daily visit to Stripe: any disputes to flag. Never fails the
    // fee repair.
    let disputes: number | string;
    try {
      disputes = await checkDisputes();
    } catch (disputeError) {
      disputes = disputeError instanceof Error ? disputeError.message : String(disputeError);
      console.error("Card dispute check failed:", disputeError);
    }

    await completeSyncRun(SYNC_TYPE, syncRunId, {
      recordsReceived: result.checked,
      recordsSaved: result.repaired,
      pagesProcessed: 1,
      throttleRetries: 0,
      metadata: { disputes, stillMissing: result.stillMissing, errors: result.errors.slice(0, 10) },
    });

    return NextResponse.json({ success: true, disputes, ...result });
  } catch (error) {
    console.error("Stripe fee repair failed:", error);

    const errorMessage =
      error instanceof Error ? error.message : "An unknown error occurred repairing Stripe fees.";

    if (syncRunId) {
      await failSyncRun(SYNC_TYPE, syncRunId, errorMessage);
    }

    return NextResponse.json({ success: false, error: errorMessage }, { status: 500 });
  }
}
