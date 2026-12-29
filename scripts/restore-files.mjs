// Puts photos and documents back into a new Supabase project, from the
// "Photos and files" folder in Google Drive.
//
//   node scripts/restore-files.mjs <folder> --to <project URL> --key <service role key>
//
// Download that folder from Drive and unzip it first (Google splits a big
// one into several zips; unzip them all into one place). Rebuild the
// database before this, so the storage buckets exist. Safe to run again:
// files that are already there are skipped.
import { readFileSync, readdirSync } from "node:fs";
import { basename, extname, join } from "node:path";

const [folder, to, url, key, secret] = process.argv.slice(2);
if (!folder || to !== "--to" || !url || key !== "--key" || !secret) {
  console.error("Usage: node scripts/restore-files.mjs <folder> --to <project URL> --key <service role key>");
  process.exit(1);
}

const TYPES = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".heic": "image/heic", ".gif": "image/gif", ".pdf": "application/pdf", ".csv": "text/csv" };
// The reverse of driveFileName in lib/fileCopyLogic.ts.
const plain = (text) => text.replaceAll("%5F", "_").replaceAll("%25", "%");

const files = readdirSync(folder, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name.includes("__"))
  .map((entry) => join(entry.parentPath ?? entry.path, entry.name));

let sent = 0;
let already = 0;
const failed = [];
let next = 0;

async function worker() {
  while (next < files.length) {
    const file = files[next++];
    const [bucket, ...rest] = basename(file).split("__");
    const path = rest.map(plain);
    const address = `${url.replace(/\/$/, "")}/storage/v1/object/${encodeURIComponent(plain(bucket))}/${path.map(encodeURIComponent).join("/")}`;
    try {
      const response = await fetch(address, {
        method: "POST",
        headers: { Authorization: `Bearer ${secret}`, apikey: secret, "Content-Type": TYPES[extname(file).toLowerCase()] ?? "application/octet-stream" },
        body: readFileSync(file),
      });
      const answer = response.ok ? "" : await response.text();
      if (response.ok) sent++;
      else if (response.status === 409 || /already exists|Duplicate/i.test(answer)) already++;
      else failed.push(`${basename(file)}: ${answer.slice(0, 120)}`);
    } catch (error) {
      failed.push(`${basename(file)}: ${error.message}`);
    }
    if ((sent + already + failed.length) % 200 === 0) console.log(`${sent + already + failed.length} of ${files.length}`);
  }
}
await Promise.all(Array.from({ length: 6 }, worker));

console.log(`${sent} put back, ${already} already there, ${failed.length} failed, of ${files.length}`);
for (const line of failed.slice(0, 20)) console.log(`  ${line}`);
process.exit(failed.length === 0 ? 0 : 1);
