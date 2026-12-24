// A copy of each weekly backup in Ryan's own Google Drive (Ryan,
// 2026-12-24), so losing the database account doesn't also lose the
// backups. The permission (drive.file) only covers files this app made:
// it can't see anything else in the Drive.
import "server-only";
import { accessTokenFromRefresh, getGoogleConnection } from "@/lib/googleOAuth";
import { backupsToDelete } from "@/lib/backupTables";

const API = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id";
const FOLDER_NAME = "Valley Turf CRM Backups";
const FOLDER_TYPE = "application/vnd.google-apps.folder";
const KEEP_IN_DRIVE = 26; // half a year of Sundays

export type DriveCopy = { connected: false } | { connected: true; error: string | null };

export type DriveFile = { id: string; name: string; createdTime: string; size?: string };

export type DriveStatus =
  | { state: "off" }
  | { state: "ok"; email: string | null; folderUrl: string | null; files: DriveFile[] }
  | { state: "error"; email: string | null; error: string };

async function call<T>(token: string, url: string, init: RequestInit = {}): Promise<{ json: T; headers: Headers }> {
  const response = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...init.headers },
    cache: "no-store",
  });
  const body = await response.text();
  let json: unknown = {};
  try {
    json = body ? JSON.parse(body) : {};
  } catch {
    // An error page instead of JSON: the status below says enough.
  }
  if (!response.ok) {
    const message = (json as { error?: { message?: string } }).error?.message;
    throw new Error(message ?? `Google Drive returned ${response.status}.`);
  }
  return { json: json as T, headers: response.headers };
}

function plainError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (message === "RECONNECT") return "Google needs you to connect again.";
  if (/has not been used in project|is disabled/i.test(message)) {
    return "The Google Drive API is turned off in your Google Cloud project. Turn it on, wait a few minutes, and try again.";
  }
  if (/storage quota/i.test(message)) return "Your Google Drive is full.";
  return message;
}

async function findFolder(token: string): Promise<string | null> {
  const q = encodeURIComponent(`name = '${FOLDER_NAME}' and mimeType = '${FOLDER_TYPE}' and trashed = false`);
  const { json } = await call<{ files?: { id: string }[] }>(token, `${API}?q=${q}&fields=files(id)&orderBy=createdTime`);
  return json.files?.[0]?.id ?? null;
}

async function listBackups(token: string, folderId: string): Promise<DriveFile[]> {
  const q = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
  const { json } = await call<{ files?: DriveFile[] }>(
    token,
    `${API}?q=${q}&fields=files(id,name,createdTime,size)&orderBy=createdTime desc&pageSize=100`
  );
  return json.files ?? [];
}

// Never throws: the backup itself is already safe, so a Drive problem is
// reported, not fatal.
export async function copyBackupToDrive(fileName: string, zip: Buffer): Promise<DriveCopy> {
  const connection = await getGoogleConnection("google_drive");
  if (!connection) return { connected: false };

  try {
    const { token } = await accessTokenFromRefresh(connection.refreshToken);
    let folderId = await findFolder(token);
    if (!folderId) {
      const { json } = await call<{ id: string }>(token, `${API}?fields=id`, {
        method: "POST",
        body: JSON.stringify({ name: FOLDER_NAME, mimeType: FOLDER_TYPE }),
      });
      folderId = json.id;
    }

    // Google hands back a one-time address to send the file to.
    const { headers } = await call(token, UPLOAD, {
      method: "POST",
      headers: { "X-Upload-Content-Type": "application/zip", "X-Upload-Content-Length": String(zip.length) },
      body: JSON.stringify({ name: fileName, parents: [folderId] }),
    });
    const address = headers.get("location");
    if (!address) throw new Error("Google Drive didn't accept the upload.");
    const { json: uploaded } = await call<{ id: string }>(token, address, {
      method: "PUT",
      headers: { "Content-Type": "application/zip" },
      body: new Uint8Array(zip),
    });

    // Tidy up only after the new one is in: an earlier copy of the same
    // day, and anything past the newest 26. They go to Drive's trash.
    const files = await listBackups(token, folderId);
    const old = new Set(backupsToDelete([...new Set(files.map((f) => f.name))], KEEP_IN_DRIVE));
    for (const file of files) {
      if (file.id === uploaded.id || !(old.has(file.name) || file.name === fileName)) continue;
      await call(token, `${API}/${file.id}`, { method: "PATCH", body: JSON.stringify({ trashed: true }) }).catch(
        (error) => console.error("Couldn't tidy an old Drive backup:", error)
      );
    }
    return { connected: true, error: null };
  } catch (error) {
    console.error("Google Drive backup failed:", error);
    return { connected: true, error: plainError(error) };
  }
}

export async function loadDriveStatus(): Promise<DriveStatus> {
  const connection = await getGoogleConnection("google_drive");
  if (!connection) return { state: "off" };
  try {
    const { token } = await accessTokenFromRefresh(connection.refreshToken);
    const folderId = await findFolder(token);
    return {
      state: "ok",
      email: connection.email,
      folderUrl: folderId ? `https://drive.google.com/drive/folders/${folderId}` : null,
      files: folderId ? await listBackups(token, folderId) : [],
    };
  } catch (error) {
    return { state: "error", email: connection.email, error: plainError(error) };
  }
}
