export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

// Loads the texts and emails copied out of Jobber into the CRM (Ryan,
// 2026-12-27). Admin only (lib/permissionRules.ts).
import { Card, PageHeader, PageShell, StatTile } from "@/app/components/ui";
import { requireAdmin } from "@/lib/currentUser";
import { countJobberMessages } from "@/lib/jobberMessages";
import ImportFile from "./ImportFile";

export default async function JobberMessagesPage() {
  await requireAdmin();
  const counts = await countJobberMessages();
  const n = (value: number) => value.toLocaleString("en-US");

  return (
    <PageShell maxWidth="max-w-3xl">
      <PageHeader kicker="Settings" title="Jobber Messages" />
      {counts && counts.saved > 0 && (
        <section className="grid gap-3 sm:grid-cols-3">
          <StatTile center label="Saved" value={n(counts.saved)} />
          <StatTile center label="With the wording" value={n(counts.withWording)} />
          <StatTile center label="No customer found" value={n(counts.unmatched)} />
        </section>
      )}
      <Card>
        {counts ? <ImportFile /> : <p className="text-center text-sm font-semibold">Run migration 166 in Supabase first.</p>}
      </Card>
    </PageShell>
  );
}
