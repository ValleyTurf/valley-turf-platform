import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// A comma left at the end of a column list makes the database reject the
// whole lookup. On 2026-12-24 that blanked every customer's property
// profile, and nothing else caught it.
function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : files(path);
    return /\.tsx?$/.test(entry.name) && !entry.name.includes(".test.") ? [path] : [];
  });
}

function strayCommas(source: string): string[] {
  return [...source.matchAll(/\.select\(\s*(["'`])([\s\S]*?)\1/g)]
    .map((match) => match[2].replace(/\s+/g, ""))
    .filter((columns) => /^,|,$|,,|,\)/.test(columns));
}

describe("column lists", () => {
  it("spots a stray comma", () => {
    expect(strayCommas(".select(`\n a,\n b,\n`)")).toHaveLength(1);
    expect(strayCommas('.select("a, b(c, d)")')).toHaveLength(0);
  });

  it("has none anywhere in the app", () => {
    const hits = [...files("app"), ...files("lib")].flatMap((file) =>
      strayCommas(readFileSync(file, "utf8")).map((columns) => `${file}: ${columns.slice(0, 80)}`)
    );
    expect(hits).toEqual([]);
  });
});
