// Pure half of copying photos and documents to Google Drive
// (lib/fileCopy.ts).

// Left free in the Google account. Gmail shares the same space, and a full
// account stops getting email.
export const KEEP_FREE_BYTES = 1024 ** 3;

// Drive has no real folders inside a name, so the whole path goes in it.
// scripts/restore-files.mjs reads it back.
export function driveFileName(bucket: string, path: string): string {
  return `${bucket}/${path}`.replaceAll("%", "%25").replaceAll("_", "%5F").replaceAll("/", "__");
}

export function fromDriveFileName(name: string): { bucket: string; path: string } | null {
  const [bucket, ...rest] = name.split("__");
  if (!bucket || rest.length === 0) return null;
  const plain = (text: string) => text.replaceAll("%5F", "_").replaceAll("%25", "%");
  return { bucket: plain(bucket), path: plain(rest.join("/")) };
}

export function fileSize(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  return `${bytes > 0 ? Math.max(1, Math.round(bytes / 1024 ** 2)) : 0} MB`;
}

// How much can still go in. null means Google sets no limit.
export function roomLeft(quota: { limit?: string; usage?: string } | undefined): number | null {
  if (!quota?.limit) return null;
  return Math.max(0, Number(quota.limit) - Number(quota.usage ?? 0) - KEEP_FREE_BYTES);
}
