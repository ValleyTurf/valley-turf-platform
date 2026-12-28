// Rebuilds the CRM's database from a weekly backup file.
//
//   node scripts/restore-backup.mjs <backup.zip> --practice
//     Builds it in a throwaway database on this computer, compares every
//     value with the file, and leaves nothing behind.
//     Needs: npm install --no-save @electric-sql/pglite
//
//   node scripts/restore-backup.mjs <backup.zip> --to "<connection string>"
//     Builds it for real in a new, EMPTY database. It stops if the database
//     already has tables. Needs: npm install --no-save pg
//
// The file itself comes from lib/backup.ts.
import { randomBytes, scryptSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";

const STATEMENT_BREAK = "-- next --";
const BATCH = 500;

const [file, mode, target] = process.argv.slice(2);
if (!file || !(mode === "--practice" || (mode === "--to" && target))) {
  console.error('Usage: node scripts/restore-backup.mjs <backup.zip> --practice | --to "<connection string>"');
  process.exit(1);
}

function readZip(path) {
  const buffer = readFileSync(path);
  const files = new Map();
  let end = buffer.length - 22;
  while (end >= 0 && buffer.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error("That isn't a zip file.");
  let at = buffer.readUInt32LE(end + 16);
  for (let i = 0; i < buffer.readUInt16LE(end + 10); i++) {
    const method = buffer.readUInt16LE(at + 10);
    const size = buffer.readUInt32LE(at + 20);
    const nameLength = buffer.readUInt16LE(at + 28);
    const local = buffer.readUInt32LE(at + 42);
    const name = buffer.toString("utf8", at + 46, at + 46 + nameLength);
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    const raw = buffer.subarray(start, start + size);
    files.set(name, (method === 8 ? inflateRawSync(raw) : raw).toString("utf8"));
    at += 46 + nameLength + buffer.readUInt16LE(at + 30) + buffer.readUInt16LE(at + 32);
  }
  return files;
}

// Cells are { text, quoted }: an empty cell in quotes is a blank, one
// without is a value that was never set.
function readCsv(text) {
  const rows = [];
  let row = [];
  let at = 0;
  while (at < text.length) {
    let value = "";
    const quoted = text[at] === '"';
    if (quoted) {
      at++;
      for (;;) {
        const close = text.indexOf('"', at);
        value += text.slice(at, close);
        at = close + 1;
        if (text[at] !== '"') break;
        value += '"';
        at++;
      }
    } else {
      const start = at;
      while (at < text.length && text[at] !== "," && text[at] !== "\r" && text[at] !== "\n") at++;
      value = text.slice(start, at);
    }
    row.push({ text: value, quoted });
    if (text[at] === ",") {
      at++;
      if (at === text.length) row.push({ text: "", quoted: false });
      continue;
    }
    if (text[at] === "\r") at++;
    at++;
    rows.push(row);
    row = [];
  }
  if (row.length > 0) rows.push(row); // The file ended on a comma.
  return rows;
}

function toValue(cell, column) {
  if (cell.text === "" && !cell.quoted) {
    // Backups from before 2026-12-28 wrote blanks and never-set the same way.
    return column.required && column.kind === "S" ? "" : null;
  }
  if (column.type === "json" || column.type === "jsonb" || column.kind === "A") {
    try {
      return JSON.parse(cell.text);
    } catch {
      return cell.text; // A plain piece of text stored in a json column.
    }
  }
  return cell.text;
}

const cellText = (value) =>
  value === null || value === undefined ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);

async function connect() {
  if (mode === "--practice") {
    const load = (name) => import(name).catch(() => null);
    const pglite = await load("@electric-sql/pglite");
    if (!pglite) throw new Error("Run this first: npm install --no-save @electric-sql/pglite");
    const extensions = {};
    for (const name of ["uuid_ossp", "pg_trgm", "pgcrypto", "citext", "unaccent", "btree_gin", "btree_gist", "fuzzystrmatch"]) {
      const found = (await load(`@electric-sql/pglite/contrib/${name}`))?.[name];
      if (found) extensions[name] = found;
    }
    const db = await pglite.PGlite.create({ extensions });
    // What a new Supabase project already has.
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema storage; create schema auth; create schema extensions;
      create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
      create table storage.objects (id uuid, bucket_id text, name text, owner uuid);
      create function auth.role() returns text language sql stable as 'select null::text';
      create function auth.uid() returns uuid language sql stable as 'select null::uuid';`);
    return { run: (sql, values) => db.query(sql, values).then((r) => r.rows), close: () => db.close() };
  }
  const pg = await import("pg").catch(() => null);
  if (!pg) throw new Error("Run this first: npm install --no-save pg");
  const client = new pg.default.Client({ connectionString: target, ssl: /localhost|127\.0\.0\.1|\/tmp/.test(target) ? undefined : { rejectUnauthorized: false } });
  await client.connect();
  return { run: (sql, values) => client.query(sql, values).then((r) => r.rows), close: () => client.end() };
}

// Some statements lean on others further down (a view on a view, a column
// that uses a function), so anything that fails waits for the next round.
async function runAll(db, sql, label) {
  let waiting = sql.split(`\n${STATEMENT_BREAK}\n`).map((s) => s.trim()).filter((s) => s && s !== ";");
  const total = waiting.length;
  while (waiting.length > 0) {
    const failed = [];
    for (const statement of waiting) {
      try {
        await db.run(statement);
      } catch (error) {
        failed.push({ statement, message: error.message });
      }
    }
    if (failed.length === waiting.length) {
      console.log(`${label}: ${total - failed.length} of ${total} done. These did not work:`);
      for (const f of failed) console.log(`  - ${f.statement.slice(0, 110).replace(/\s+/g, " ")}\n      ${f.message}`);
      return failed.length;
    }
    waiting = failed.map((f) => f.statement);
  }
  console.log(`${label}: all ${total} done`);
  return 0;
}

async function columnsOf(db) {
  const rows = await db.run(`
    select c.relname as table, a.attname as name, t.typname as type, t.typcategory as kind,
           a.attnotnull as required, a.atthasdef or a.attidentity <> '' as filled, a.attgenerated <> '' as generated
      from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
      join pg_type t on t.oid = a.atttypid
     where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by c.relname, a.attnum`);
  const tables = new Map();
  for (const row of rows) tables.set(row.table, [...(tables.get(row.table) ?? []), row]);
  return tables;
}

const files = readZip(file);
if (!files.has("1-tables.sql") || !files.has("2-rules.sql")) {
  console.error("This backup is from before the structure was included (migration 169), so it can't rebuild a database by itself.");
  process.exit(1);
}

const db = await connect();
await db.run("set timezone to 'UTC'");
await db.run("set check_function_bodies to off");

const [{ count: existing }] = await db.run(
  "select count(*)::int as count from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'"
);
if (existing > 0) {
  console.error(`Stopped: that database already has ${existing} tables. Restore into a new, empty project.`);
  await db.close();
  process.exit(1);
}

let problems = await runAll(db, files.get("1-tables.sql"), "Tables");
const tables = await columnsOf(db);
const manifest = new Map(
  [...files.get("MANIFEST.txt").matchAll(/^ {2}(\S+): (\d+)$/gm)].map((m) => [m[1], Number(m[2])])
);

let totalRows = 0;
let checked = 0;
let different = 0;

for (const [name, text] of files) {
  if (!name.endsWith(".csv")) continue;
  const table = name.slice(0, -4);
  const columns = tables.get(table);
  const [header = [], ...lines] = readCsv(text);
  if (!columns) {
    if (lines.length > 0) {
      problems++;
      console.log(`  ${table}: ${lines.length} rows, but there is no such table`);
    }
    continue;
  }

  const byName = new Map(columns.map((c) => [c.name, c]));
  const names = header.map((cell) => cell.text);
  const unknown = names.filter((n) => !byName.has(n));
  if (unknown.length > 0) {
    problems++;
    console.log(`  ${table}: columns in the file that the table doesn't have: ${unknown.join(", ")}`);
  }
  // Held back from the backup but required, like a password.
  const missing = columns.filter((c) => lines.length > 0 && c.required && !c.filled && !names.includes(c.name));
  const used = names.filter((n) => byName.has(n) && !byName.get(n).generated);
  const target = [...used, ...missing.map((c) => c.name)].map((n) => `"${n}"`).join(", ");
  const rows = lines.map((line) => {
    const row = Object.fromEntries(missing.map((c) => [c.name, ""]));
    names.forEach((n, i) => {
      if (used.includes(n)) row[n] = toValue(line[i] ?? { text: "", quoted: false }, byName.get(n));
    });
    return row;
  });

  try {
    for (let i = 0; i < rows.length; i += BATCH) {
      await db.run(
        `insert into public."${table}" (${target}) overriding system value select ${target} from jsonb_populate_recordset(null::public."${table}", $1::jsonb)`,
        [JSON.stringify(rows.slice(i, i + BATCH))]
      );
    }
  } catch (error) {
    problems++;
    console.log(`  ${table}: rows did not load: ${error.message}`);
    continue;
  }

  const [{ count }] = await db.run(`select count(*)::int as count from public."${table}"`);
  totalRows += count;
  const expected = manifest.get(table) ?? 0;
  if (count !== expected) {
    problems++;
    console.log(`  ${table}: ${count} rows, expected ${expected}`);
  }

  if (mode === "--practice" && count > 0) {
    // Every value, against the file.
    const sorted = (list) => list.map((cells) => JSON.stringify(cells)).sort();
    const back = await db.run(`select to_jsonb(this_row) as row from public."${table}" this_row`);
    const keep = names.map((n, i) => [n, i]).filter(([n]) => byName.has(n));
    const a = sorted(lines.map((line) => keep.map(([, i]) => canonical(line[i]?.text ?? ""))));
    const b = sorted(back.map(({ row }) => keep.map(([n]) => canonical(cellText(row[n])))));
    checked += a.length * keep.length;
    const off = a.filter((row, i) => row !== b[i]).length;
    if (off > 0) {
      different += off;
      problems++;
      console.log(`  ${table}: ${off} rows came back different, e.g.\n      file ${a.find((row, i) => row !== b[i]).slice(0, 300)}\n      now  ${b.find((row, i) => row !== a[i]).slice(0, 300)}`);
    }
  }
}

// Same value, however its keys happen to be ordered.
function canonical(text) {
  if (text[0] !== "{" && text[0] !== "[") return text;
  const order = (value) =>
    Array.isArray(value)
      ? value.map(order)
      : value && typeof value === "object"
        ? Object.fromEntries(Object.keys(value).sort().map((k) => [k, order(value[k])]))
        : value;
  try {
    return JSON.stringify(order(JSON.parse(text)));
  } catch {
    return text;
  }
}

console.log(`Rows: ${totalRows.toLocaleString("en-US")} loaded into ${tables.size} tables`);
problems += await runAll(db, files.get("2-rules.sql"), "Keys, links, views and access");

if (mode === "--practice") {
  console.log(`Compared ${checked.toLocaleString("en-US")} values with the file: ${different === 0 ? "all the same" : `${different} rows differ`}`);
  // Views only prove themselves when they're read.
  const views = await db.run("select relname as name from pg_class where relnamespace = 'public'::regnamespace and relkind in ('v', 'm') order by 1");
  let broken = 0;
  for (const { name } of views) {
    try {
      await db.run(`select count(*) from public."${name}"`);
    } catch (error) {
      broken++;
      console.log(`  view ${name}: ${error.message}`);
    }
  }
  problems += broken;
  console.log(`Views: ${views.length - broken} of ${views.length} work`);
} else if (tables.has("users")) {
  const [admin] = await db.run("select id, email from public.users where role = 'admin' and active order by created_at limit 1");
  if (admin) {
    const password = randomBytes(9).toString("base64url");
    const salt = randomBytes(16).toString("hex");
    await db.run("update public.users set password_hash = $1 where id = $2", [`${salt}:${scryptSync(password, salt, 64).toString("hex")}`, admin.id]);
    console.log(`Sign in as ${admin.email} with this temporary password, then change it: ${password}`);
  }
}

await db.close();
console.log(problems === 0 ? "\nThe backup rebuilds the whole database." : `\n${problems} problem${problems === 1 ? "" : "s"} to fix.`);
process.exit(problems === 0 ? 0 : 1);
