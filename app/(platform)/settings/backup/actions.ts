"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/currentUser";
import { buildBackup, storeBackup } from "@/lib/backup";
import { copyBackupToDrive } from "@/lib/driveBackup";

// The same thing Sunday's backup does, minus the email.
export async function backUpNow(): Promise<{ ok: boolean; message: string }> {
  try {
    await requireAdmin();
    const built = await buildBackup();
    await storeBackup(built);
    const drive = await copyBackupToDrive(built.fileName, built.zip);
    revalidatePath("/settings/backup");

    const missing = built.summary.failedTables;
    if (drive.connected && drive.error) {
      return { ok: false, message: `Saved, but the Google Drive copy failed: ${drive.error}` };
    }
    if (missing.length > 0) return { ok: false, message: `Saved, but missing: ${missing.join(", ")}` };
    return { ok: true, message: drive.connected ? "Saved, with a copy in Google Drive." : "Saved." };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "The backup failed." };
  }
}
