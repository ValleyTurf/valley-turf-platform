import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Supabase returns at most 1000 rows per request and says nothing about the
// rest. Once there were more than 1000 customers, campaigns and the map
// quietly left the newest ones out (2026-12-25). Any read of a big table
// has to page (fetchAllRows / .range), look up a known set (selectByIds /
// .in), or narrow to one customer, one invoice or a span of dates.
const BIG_TABLES = [
  "customers",
  "customer_financials",
  "expenses",
  "invoice_cost_breakdown",
  "invoice_financials",
  "jobber_invoices",
  "jobber_payments",
  "jobber_visits",
  "scans",
  "visit_material_usage",
];

const BOUNDED = /\.(range|limit|single|maybeSingle|in|eq|insert|update|upsert|delete)\(|head: true/;
const DATE_SPAN = /\.(gte|gt)\([\s\S]*\.(lte|lt)\(/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !entry.name.includes(".test.") ? [path] : [];
  });
}

function unboundedReads(source: string): string[] {
  const found: string[] = [];
  for (const match of source.matchAll(/\.from\(\s*"(\w+)"\s*\)/g)) {
    if (!BIG_TABLES.includes(match[1])) continue;
    const start = match.index + match[0].length;
    // The query runs to the end of its statement; a query kept in a variable
    // may be paged a little further down.
    const kept = /(let|const) \w+ = \w+\s*$/.test(source.slice(Math.max(0, match.index - 60), match.index));
    const end = source.indexOf(";", start);
    const query = source.slice(start, kept ? start + 2500 : end === -1 ? undefined : end);
    if (query.includes(".select(") && !BOUNDED.test(query) && !DATE_SPAN.test(query)) {
      found.push(`${match[1]} (line ${source.slice(0, match.index).split("\n").length})`);
    }
  }
  return found;
}

// Pages are only whole if every request puts the rows in the same order, and
// that takes a column no two rows share. Without one, some rows come back
// twice and others never: Revenue's yearly chart had November 2026 at
// $16,395 when it was $14,234 (2027-01-01).
const ONE_PER_ROW = [
  "id",
  "jobber_client_id",
  "jobber_invoice_id",
  "jobber_job_id",
  "jobber_payment_id",
  "jobber_payment_record_id",
  "jobber_visit_id",
  "photo_path",
];

function unorderedPages(source: string): string[] {
  return [...source.matchAll(/\.range\(/g)].flatMap((match) => {
    const before = source.slice(0, match.index);
    const from = [...before.matchAll(/\.from\(\s*"(\w+)"\s*\)/g)].pop();
    if (!from) return [];
    const ordered = [...before.slice(from.index).matchAll(/\.order\(\s*"(\w+)"/g)].some((order) => ONE_PER_ROW.includes(order[1]));
    return ordered ? [] : [`${from[1]} (line ${before.split("\n").length})`];
  });
}

describe("reads of big tables", () => {
  it("puts every page in an order no two rows share", () => {
    expect(unorderedPages('db.from("expenses").select("amount").range(a, b);')).toHaveLength(1);
    expect(unorderedPages('db.from("expenses").select("amount").order("expense_date").range(a, b);')).toHaveLength(1);
    expect(unorderedPages('db.from("expenses").select("amount").order("expense_date").order("id").range(a, b);')).toHaveLength(0);
    const problems = ["app", "lib"].flatMap(sourceFiles).flatMap((file) => unorderedPages(readFileSync(file, "utf8")).map((hit) => `${file}: ${hit}`));
    expect(problems).toEqual([]);
  });

  it("spots a read with no limit, and accepts paged or narrowed ones", () => {
    expect(unboundedReads('await db.from("customers").select("id").not("phone", "is", null);')).toHaveLength(1);
    expect(unboundedReads('await db.from("customers").select("id").order("id").range(a, b);')).toHaveLength(0);
    expect(unboundedReads('await db.from("customers").select("id").eq("id", id);')).toHaveLength(0);
    expect(
      unboundedReads('await db.from("jobber_visits").select("id").gte("start_at", a).lt("start_at", b);')
    ).toHaveLength(0);
  });

  it("never asks for more than 1000 in one go", () => {
    // .limit(5000) still returns 1000, so it only hides the problem.
    const problems = ["app", "lib"].flatMap(sourceFiles).filter((file) =>
      [...readFileSync(file, "utf8").matchAll(/\.limit\((\d+)\)/g)].some((m) => Number(m[1]) > 1000)
    );
    expect(problems).toEqual([]);
  });

  it("never leaves rows past 1000 behind", () => {
    const problems = ["app", "lib"]
      .flatMap(sourceFiles)
      .flatMap((file) => unboundedReads(readFileSync(file, "utf8").replace(/^\s*\/\/.*$/gm, "")).map((hit) => `${file}: ${hit}`));
    expect(problems).toEqual([]);
  });
});
