// Settings, Permissions: what Manager and Staff logins can open and see, and
// anyone set up differently (Ryan, 2027-01-02). The switches and what each one
// opens are in lib/accessRules.ts. Admins only.
import { PageShell } from "@/app/components/ui";
import { ACCESS, accessFor, can, SUGGESTED, oldSections, type OldRow, type SavedSwitch } from "@/lib/accessRules";
import { requireAdmin } from "@/lib/currentUser";
import { supabaseServer } from "@/lib/supabase-server";
import PermissionsForm, { type ColumnInfo } from "./PermissionsForm";

export const dynamic = "force-dynamic";

export default async function PermissionsPage() {
  await requireAdmin();
  const [people, saved, old] = await Promise.all([
    supabaseServer.from("users").select("id, name, role").eq("active", true).order("name"),
    supabaseServer.from("access_switches").select("who, permission, allowed").limit(1000),
    supabaseServer.from("role_permissions").select("role, section, allowed"),
  ]);
  const problem = people.error ?? old.error;
  if (problem) throw new Error(problem.message);

  const rows = (saved.data ?? []) as SavedSwitch[];
  const sections = (role: string) => oldSections((old.data ?? []) as OldRow[], role);
  const crew = (people.data ?? []).filter((person) => person.role !== "admin") as { id: string; name: string; role: "manager" | "staff" }[];
  // A switch under a page that's off still keeps its own setting.
  const keysOn = (id: string, role: "manager" | "staff") => [...accessFor({ id, role }, rows, sections(role))];

  const column = (role: "manager" | "staff", name: string): ColumnInfo => {
    const count = crew.filter((person) => person.role === role).length;
    return { who: role, name, note: count === 0 ? "Nobody yet" : `${count} ${count === 1 ? "person" : "people"}`, on: keysOn("", role) };
  };
  const first = (name: string) => name.split(" ")[0];

  return (
    <PageShell>
      <PermissionsForm
        ready={!saved.error}
        columns={[
          column("manager", "Manager"),
          column("staff", "Staff"),
          ...crew
            .filter((person) => rows.some((row) => row.who === `user:${person.id}`))
            .map((person): ColumnInfo => ({ who: `user:${person.id}`, name: first(person.name), note: null, on: keysOn(person.id, person.role) })),
        ]}
        people={crew.map((person) => ({ who: `user:${person.id}`, name: first(person.name), role: person.role }))}
        suggested={{
          manager: ACCESS.map((info) => info.key).filter((key) => can(SUGGESTED.manager, key)),
          staff: ACCESS.map((info) => info.key).filter((key) => can(SUGGESTED.staff, key)),
        }}
      />
    </PageShell>
  );
}
