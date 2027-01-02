"use server";

import { revalidatePath } from "next/cache";
import { ACCESS, accessFor, isAccessKey, oldSections, type OldRow, type SavedSwitch } from "@/lib/accessRules";
import { recordAuditLog } from "@/lib/auditLog";
import { requireAdmin } from "@/lib/currentUser";
import { supabaseServer } from "@/lib/supabase-server";

// Every column as it's on the screen. Anyone whose own column is gone goes back
// to their role's.
export async function savePermissions(columns: { who: string; on: string[] }[]): Promise<{ error: string | null }> {
  const actor = await requireAdmin();
  const [people, before, sections] = await Promise.all([
    supabaseServer.from("users").select("id, name, role"),
    supabaseServer.from("access_switches").select("who, permission, allowed").limit(1000),
    supabaseServer.from("role_permissions").select("role, section, allowed"),
  ]);
  if (before.error) return { error: /access_switches/.test(before.error.message) ? "Run migration 184 in Supabase first." : before.error.message };
  if (people.error) return { error: people.error.message };

  const names = new Map([
    ["manager", "Manager"],
    ["staff", "Staff"],
    ...(people.data ?? [])
      .filter((person) => person.role !== "admin")
      .map((person): [string, string] => [`user:${person.id}`, person.name as string]),
  ]);
  if (columns.some((column) => !names.has(column.who)) || !["manager", "staff"].every((role) => columns.some((column) => column.who === role))) {
    return { error: "Someone's login changed since this page loaded. Refresh and try again." };
  }

  const now = new Date().toISOString();
  const { error } = await supabaseServer.from("access_switches").upsert(
    columns.flatMap(({ who, on }) => {
      const chosen = new Set(on.filter(isAccessKey));
      return ACCESS.filter((info) => !info.always).map((info) => ({ who, permission: info.key, allowed: chosen.has(info.key), updated_at: now }));
    }),
    { onConflict: "who,permission" },
  );
  if (error) return { error: error.message };

  const old = (before.data ?? []) as SavedSwitch[];
  const gone = [...new Set(old.map((row) => row.who))].filter((who) => who.startsWith("user:") && !columns.some((column) => column.who === who));
  if (gone.length > 0) {
    const removed = await supabaseServer.from("access_switches").delete().in("who", gone);
    if (removed.error) return { error: removed.error.message };
  }

  // Only what changed, from what each of them could do before.
  const roles = new Map((people.data ?? []).map((person) => [`user:${person.id}`, person.role as "manager" | "staff"]));
  const changes = { before: {} as Record<string, boolean>, after: {} as Record<string, boolean> };
  for (const { who, on } of columns) {
    const role = who === "manager" || who === "staff" ? who : roles.get(who)!;
    const could = accessFor({ id: who.replace(/^user:/, ""), role }, old, oldSections((sections.data ?? []) as OldRow[], role));
    for (const info of ACCESS) {
      const next = info.always || on.includes(info.key);
      if (could.has(info.key) === next) continue;
      changes.before[`${names.get(who)}: ${info.label}`] = could.has(info.key);
      changes.after[`${names.get(who)}: ${info.label}`] = next;
    }
  }
  for (const who of gone) {
    changes.before[`${names.get(who) ?? "Someone"}: own column`] = true;
    changes.after[`${names.get(who) ?? "Someone"}: own column`] = false;
  }
  await recordAuditLog({ actor, action: "update", entityType: "role_permissions", entityLabel: "Permissions", ...changes });

  revalidatePath("/settings/permissions");
  return { error: null };
}
