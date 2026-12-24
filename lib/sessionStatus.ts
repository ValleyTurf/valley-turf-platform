// Is this signed-in person still allowed in? (Ryan, 2026-12-24.) The
// sign-in cookie is good for 30 days and says who they were when they
// signed in, so turning a login off, deleting it or changing its role did
// nothing on a device already signed in. proxy.ts asks here on every
// request; the answer is remembered for a few seconds so pages stay fast.
//
// Plain fetch, not lib/supabase-server.ts: proxy.ts can't load that.
import type { Role } from "@/lib/auth";

export type SessionStatus =
  | { state: "ok"; name: string; email: string; role: Role }
  | { state: "revoked" }
  // The lookup itself failed. The cookie was already verified, so a
  // database hiccup shouldn't sign everyone out.
  | { state: "unknown" };

const REMEMBER_MS = 15_000;
const remembered = new Map<string, { status: SessionStatus; until: number }>();

export function statusFromRows(rows: unknown): SessionStatus {
  if (!Array.isArray(rows)) return { state: "unknown" };
  const row = rows[0] as { name?: unknown; email?: unknown; role?: unknown; active?: unknown } | undefined;
  if (!row || row.active !== true) return { state: "revoked" };
  if (row.role !== "admin" && row.role !== "manager" && row.role !== "staff") return { state: "revoked" };
  return { state: "ok", name: String(row.name ?? ""), email: String(row.email ?? ""), role: row.role };
}

async function lookUp(userId: string): Promise<SessionStatus> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { state: "unknown" };
  try {
    const response = await fetch(
      `${url}/rest/v1/users?id=eq.${encodeURIComponent(userId)}&select=name,email,role,active`,
      {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
        cache: "no-store",
        signal: AbortSignal.timeout(3000),
      }
    );
    if (!response.ok) return { state: "unknown" };
    return statusFromRows(await response.json());
  } catch {
    return { state: "unknown" };
  }
}

export async function sessionStatus(userId: string, now = Date.now()): Promise<SessionStatus> {
  const known = remembered.get(userId);
  if (known && known.until > now) return known.status;
  const status = await lookUp(userId);
  if (status.state !== "unknown") remembered.set(userId, { status, until: now + REMEMBER_MS });
  return status;
}
