// Which switches one signed-in person has on (Settings, Permissions). proxy.ts
// asks on every request and remembers the answer for a few seconds.
//
// Plain fetch, not lib/supabase-server.ts: proxy.ts can't load that.
import type { Role } from "@/lib/auth";
import { accessFor, can, EVERYTHING, type Access, type OldSections, type SavedSwitch } from "@/lib/accessRules";

const REMEMBER_MS = 15_000;
const remembered = new Map<string, { access: Access; until: number }>();

// Only what's always on, like My Day. For when the switches can't be read: an
// unreachable table should never open a page.
const ALWAYS: Access = new Set([...EVERYTHING].filter((key) => can(new Set(), key)));

async function read(path: string): Promise<{ status: number; rows: unknown[] } | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  try {
    const response = await fetch(`${url}/rest/v1/${path}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    const body = response.ok ? await response.json() : [];
    return { status: response.status, rows: Array.isArray(body) ? body : [] };
  } catch {
    return null;
  }
}

export async function accessOf(person: { id: string; role: Role }, now = Date.now()): Promise<Access> {
  if (person.role === "admin") return EVERYTHING;
  const name = `${person.role} ${person.id}`;
  const known = remembered.get(name);
  if (known && known.until > now) return known.access;

  const who = encodeURIComponent(`("${person.role}","user:${person.id}")`);
  const [saved, old] = await Promise.all([
    read(`access_switches?who=in.${who}&select=who,permission,allowed`),
    read(`role_permissions?role=eq.${person.role}&select=section,allowed`),
  ]);
  // 404: migration 184 hasn't been run, so nothing has been saved yet.
  const readable = saved && old && (saved.status < 300 || saved.status === 404) && old.status < 300;
  if (!readable) return known?.access ?? ALWAYS;

  const sections: OldSections = Object.fromEntries((old.rows as { section: string; allowed: boolean }[]).map((row) => [row.section, row.allowed]));
  const access = accessFor(person, saved.status < 300 ? (saved.rows as SavedSwitch[]) : [], sections);
  remembered.set(name, { access, until: now + REMEMBER_MS });
  return access;
}
