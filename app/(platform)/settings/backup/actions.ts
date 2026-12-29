"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/currentUser";
import { buildBackup, storeBackup } from "@/lib/backup";
import { copyBackupToDrive } from "@/lib/driveBackup";
import { copyFiles } from "@/lib/fileCopy";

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

// One stretch of copying photos and documents; the page keeps asking.
export async function copyMoreFiles(): Promise<{ copied: number; failed: number; error: string | null }> {
  try {
    await requireAdmin();
    const { connected, copied, failed, error } = await copyFiles({ seconds: 25, limit: 200 });
    if (!connected) return { copied, failed: 0, error: "Connect Google Drive first." };
    return { copied, failed: failed.length, error };
  } catch (error) {
    return { copied: 0, failed: 0, error: error instanceof Error ? error.message : "Copying failed." };
  }
}
