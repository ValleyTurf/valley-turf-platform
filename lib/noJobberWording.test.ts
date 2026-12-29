import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

// Jobber is gone (2026-12-29), so nothing on a page should name it. Table
// and column names like jobber_client_id stay: the data hangs off them.
function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.tsx?$/.test(entry.name) && !entry.name.includes(".test.") ? [path] : [];
  });
}

it("never shows the word Jobber", () => {
  const hits = [...files("app"), ...files("lib")]
    // The category names in a QuickBooks export are its own.
    .filter((file) => !file.endsWith("quickbooksImport.ts"))
    .flatMap((file) =>
      readFileSync(file, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/(^|\s)\/\/.*$/gm, "")
        .split("\n")
        .filter((line) => /\bJobber\b/.test(line) && !/console\.(error|warn|log)/.test(line))
        .map((line) => `${file}: ${line.trim()}`)
    );
  expect(hits).toEqual([]);
});
