// Copies job photos and documents to Google Drive, each one once (Ryan,
// 2026-12-28). They only live in Supabase otherwise. Newest first, a few at
// a time, and it stops before the Google account gets full. A photo deleted
// here keeps its copy in Drive.
import "server-only";
import { BACKUP_FOLDER } from "@/lib/driveBackup";
import { driveFileName, fileSize, roomLeft } from "@/lib/fileCopyLogic";
import { DRIVE_FULL, findOrMakeFolder, plainDriveError, storageQuota, uploadFile } from "@/lib/googleDrive";
import { accessTokenFromRefresh, getGoogleConnection } from "@/lib/googleOAuth";
import { supabaseServer } from "@/lib/supabase-server";

const FILES_FOLDER = "Photos and files";
const AT_ONCE = 4;
// Past this many in a row something is wrong with more than one file.
const GIVE_UP_AFTER = 10;

export type FileTotals = { files: number; bytes: number; waiting: number; waitingBytes: number };

// null until migration 170 has been run.
export async function loadFileTotals(): Promise<FileTotals | null> {
  const { data, error } = await supabaseServer.rpc("file_copy_totals").maybeSingle();
  if (error || !data) return null;
  const row = data as { files: number; bytes: number; waiting: number; waiting_bytes: number };
  return { files: Number(row.files), bytes: Number(row.bytes), waiting: Number(row.waiting), waitingBytes: Number(row.waiting_bytes) };
}

type Waiting = { bucket: string; path: string; size_bytes: number; mime_type: string | null };

export type CopyResult = { connected: boolean; copied: number; failed: string[]; error: string | null };

export async function copyFiles({ seconds, limit }: { seconds: number; limit: number }): Promise<CopyResult> {
  const stopAt = Date.now() + seconds * 1000;
  const failed: string[] = [];
  let copied = 0;
  let error: string | null = null;

  const connection = await getGoogleConnection("google_drive");
  if (!connection) return { connected: false, copied, failed, error };

  try {
    const { data, error: listError } = await supabaseServer.rpc("files_to_copy", { p_limit: limit });
    if (listError) {
      // Before migration 170 there's nothing to do yet.
      if (/could not find|does not exist|schema cache/i.test(listError.message)) return { connected: true, copied, failed, error };
      throw new Error(listError.message);
    }
    const files = (data ?? []) as Waiting[];
    if (files.length === 0) return { connected: true, copied, failed, error };

    const { token } = await accessTokenFromRefresh(connection.refreshToken);
    const parent = await findOrMakeFolder(token, BACKUP_FOLDER);
    const folderId = await findOrMakeFolder(token, FILES_FOLDER, parent);
    let room = roomLeft(await storageQuota(token));

    let next = 0;
    let badInARow = 0;
    const worker = async () => {
      while (next < files.length && Date.now() < stopAt && !error) {
        const file = files[next++];
        if (room !== null) {
          room -= Number(file.size_bytes);
          if (room < 0) {
            error = `Google Drive is almost full, so this stopped to leave ${fileSize(1024 ** 3)} for email.`;
            return;
          }
        }
        try {
          const { data: blob, error: readError } = await supabaseServer.storage.from(file.bucket).download(file.path);
          if (!blob) throw new Error(readError?.message ?? "It couldn't be read.");
          const bytes = new Uint8Array(await blob.arrayBuffer());
          const driveId = await uploadFile(token, {
            name: driveFileName(file.bucket, file.path),
            folderId,
            type: file.mime_type || "application/octet-stream",
            bytes,
          });
          const { error: saveError } = await supabaseServer
            .from("file_copies")
            .upsert({ bucket: file.bucket, path: file.path, drive_id: driveId, size_bytes: bytes.length });
          if (saveError) throw new Error(saveError.message);
          copied++;
          badInARow = 0;
        } catch (cause) {
          const reason = plainDriveError(cause);
          failed.push(`${file.bucket}/${file.path}: ${reason}`);
          if (reason === DRIVE_FULL || ++badInARow >= GIVE_UP_AFTER) error = reason;
        }
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, worker));
  } catch (cause) {
    console.error("Copying files to Google Drive failed:", cause);
    error = plainDriveError(cause);
  }
  return { connected: true, copied, failed, error };
}
