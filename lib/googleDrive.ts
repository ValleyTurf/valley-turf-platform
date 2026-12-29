// Talking to Ryan's own Google Drive. The permission (drive.file) only
// covers files this app made: it can't see anything else in there.
import "server-only";

const API = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id";
const FOLDER_TYPE = "application/vnd.google-apps.folder";

export type DriveFile = { id: string; name: string; createdTime: string; size?: string };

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

export const DRIVE_FULL = "Your Google Drive is full.";

export function plainDriveError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (message === "RECONNECT") return "Google needs you to connect again.";
  if (/has not been used in project|is disabled/i.test(message)) {
    return "The Google Drive API is turned off in your Google Cloud project. Turn it on, wait a few minutes, and try again.";
  }
  if (/storage quota/i.test(message)) return DRIVE_FULL;
  return message;
}

export async function findFolder(token: string, name: string, parent?: string): Promise<string | null> {
  const q = encodeURIComponent(
    `name = '${name}' and mimeType = '${FOLDER_TYPE}' and trashed = false${parent ? ` and '${parent}' in parents` : ""}`
  );
  const { json } = await call<{ files?: { id: string }[] }>(token, `${API}?q=${q}&fields=files(id)&orderBy=createdTime`);
  return json.files?.[0]?.id ?? null;
}

export async function findOrMakeFolder(token: string, name: string, parent?: string): Promise<string> {
  const found = await findFolder(token, name, parent);
  if (found) return found;
  const { json } = await call<{ id: string }>(token, `${API}?fields=id`, {
    method: "POST",
    body: JSON.stringify({ name, mimeType: FOLDER_TYPE, ...(parent ? { parents: [parent] } : {}) }),
  });
  return json.id;
}

// Newest first, without folders.
export async function listFiles(token: string, folderId: string): Promise<DriveFile[]> {
  const q = encodeURIComponent(`'${folderId}' in parents and mimeType != '${FOLDER_TYPE}' and trashed = false`);
  const { json } = await call<{ files?: DriveFile[] }>(
    token,
    `${API}?q=${q}&fields=files(id,name,createdTime,size)&orderBy=createdTime desc&pageSize=100`
  );
  return json.files ?? [];
}

export async function uploadFile(
  token: string,
  file: { name: string; folderId: string; type: string; bytes: Uint8Array<ArrayBuffer> }
): Promise<string> {
  // Google hands back a one-time address to send the file to.
  const { headers } = await call(token, UPLOAD, {
    method: "POST",
    headers: { "X-Upload-Content-Type": file.type, "X-Upload-Content-Length": String(file.bytes.length) },
    body: JSON.stringify({ name: file.name, parents: [file.folderId] }),
  });
  const address = headers.get("location");
  if (!address) throw new Error("Google Drive didn't accept the upload.");
  const { json } = await call<{ id: string }>(token, address, {
    method: "PUT",
    headers: { "Content-Type": file.type },
    body: file.bytes,
  });
  return json.id;
}

export async function moveToTrash(token: string, fileId: string): Promise<void> {
  await call(token, `${API}/${fileId}`, { method: "PATCH", body: JSON.stringify({ trashed: true }) });
}

export async function storageQuota(token: string): Promise<{ limit?: string; usage?: string } | undefined> {
  const { json } = await call<{ storageQuota?: { limit?: string; usage?: string } }>(
    token,
    "https://www.googleapis.com/drive/v3/about?fields=storageQuota"
  );
  return json.storageQuota;
}
