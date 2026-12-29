// A copy of each weekly backup in Ryan's own Google Drive (Ryan,
// 2026-12-24), so losing the database account doesn't also lose the
// backups. Photos and documents go in a folder inside it (lib/fileCopy.ts).
import "server-only";
import { backupsToDelete } from "@/lib/backupTables";
import {
  findFolder,
  findOrMakeFolder,
  listFiles,
  moveToTrash,
  plainDriveError,
  storageQuota,
  uploadFile,
  type DriveFile,
} from "@/lib/googleDrive";
import { accessTokenFromRefresh, getGoogleConnection } from "@/lib/googleOAuth";
import { roomLeft } from "@/lib/fileCopyLogic";

export const BACKUP_FOLDER = "Valley Turf CRM Backups";
const KEEP_IN_DRIVE = 26; // half a year of Sundays

export type DriveCopy = { connected: false } | { connected: true; error: string | null };

export type DriveStatus =
  | { state: "off" }
  | { state: "ok"; email: string | null; folderUrl: string | null; files: DriveFile[]; room: number | null }
  | { state: "error"; email: string | null; error: string };

// Never throws: the backup itself is already safe, so a Drive problem is
// reported, not fatal.
export async function copyBackupToDrive(fileName: string, zip: Buffer): Promise<DriveCopy> {
  const connection = await getGoogleConnection("google_drive");
  if (!connection) return { connected: false };

  try {
    const { token } = await accessTokenFromRefresh(connection.refreshToken);
    const folderId = await findOrMakeFolder(token, BACKUP_FOLDER);
    const uploadedId = await uploadFile(token, { name: fileName, folderId, type: "application/zip", bytes: new Uint8Array(zip) });

    // Tidy up only after the new one is in: an earlier copy of the same
    // day, and anything past the newest 26. They go to Drive's trash.
    const files = await listFiles(token, folderId);
    const old = new Set(backupsToDelete([...new Set(files.map((f) => f.name))], KEEP_IN_DRIVE));
    for (const file of files) {
      if (file.id === uploadedId || !(old.has(file.name) || file.name === fileName)) continue;
      await moveToTrash(token, file.id).catch((error) => console.error("Couldn't tidy an old Drive backup:", error));
    }
    return { connected: true, error: null };
  } catch (error) {
    console.error("Google Drive backup failed:", error);
    return { connected: true, error: plainDriveError(error) };
  }
}

export async function loadDriveStatus(): Promise<DriveStatus> {
  const connection = await getGoogleConnection("google_drive");
  if (!connection) return { state: "off" };
  try {
    const { token } = await accessTokenFromRefresh(connection.refreshToken);
    const [folderId, quota] = await Promise.all([findFolder(token, BACKUP_FOLDER), storageQuota(token)]);
    return {
      state: "ok",
      email: connection.email,
      folderUrl: folderId ? `https://drive.google.com/drive/folders/${folderId}` : null,
      files: folderId ? await listFiles(token, folderId) : [],
      room: roomLeft(quota),
    };
  } catch (error) {
    return { state: "error", email: connection.email, error: plainDriveError(error) };
  }
}
