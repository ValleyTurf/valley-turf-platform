export const dynamic = "force-dynamic";
export const revalidate = 0;

// Moves customers from paying through Jobber to paying natively. Each
// customer saves a card through a secure link; once they do, they switch to
// native invoicing and autopay automatically.
import Link from "@/app/components/Link";
import { listMigrationRows } from "@/lib/nativeMigration";
import {
  ACTIVE_WINDOW_DAYS,
  daysSince,
  fetchLastInvoiceDateByClient,
  fetchRecurringClientIds,
} from "@/lib/activeCustomers";
import { getBusiness } from "@/lib/business";
import { listPendingBatches } from "@/lib/nativeMigrationSchedule";
import {
  defaultInviteTemplate,
  describeOpening,
  inviteWindowOpen,
  nextInviteOpening,
  MAX_INVITES_PER_BATCH,
} from "@/lib/nativeMigrationLogic";
import MigrationTable from "./MigrationTable";
import ScheduledBatches, { type ScheduledBatchView } from "./ScheduledBatches";

type View = "no_card" | "invited" | "saved";

const VIEWS: { value: View; label: string }[] = [
  { value: "no_card", label: "No card saved" },
  { value: "invited", label: "Asked, no card yet" },
  { value: "saved", label: "Card saved" },
];

function isView(value: string | undefined): value is View {
  return VIEWS.some((view) => view.value === value);
}

export default async function NativeMigrationPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const params = await searchParams;
  const view: View = isView(params.view) ? params.view : "no_card";

  const [rows, recurringIds, lastInvoiceByClient, pendingBatches] = await Promise.all([
    listMigrationRows(),
    fetchRecurringClientIds(),
    fetchLastInvoiceDateByClient(),
    listPendingBatches(),
  ]);

  // Customers on native payments whose Jobber billing is not yet marked off,
  // newest switch first. Not limited to "active" customers on purpose: anyone
  // native still needs Jobber turned off.
  const nameById = new Map(rows.map((row) => [row.jobberClientId, row.name]));
  const scheduledIds = Array.from(new Set(pendingBatches.flatMap((batch) => batch.clientIds)));
  const batchViews: ScheduledBatchView[] = pendingBatches.map((batch) => ({
    id: batch.id,
    count: batch.clientIds.length,
    whenLabel: describeOpening(new Date(batch.sendAfter), new Date()),
    byName: batch.scheduledByName,
    message: batch.template,
    names: batch.clientIds.map((id) => nameById.get(id) ?? id),
  }));

  const activeRows = rows.filter((row) => {
    if (recurringIds.has(row.jobberClientId)) return true;
    const last = lastInvoiceByClient.get(row.jobberClientId);
    return last !== undefined && daysSince(last) <= ACTIVE_WINDOW_DAYS;
  });

  const counts = {
    notInvited: activeRows.filter((r) => r.stage === "not_invited").length,
    invited: activeRows.filter((r) => r.stage === "invited").length,
    saved: activeRows.filter((r) => r.stage === "card_saved").length,
  };

  const visible = activeRows.filter((row) => {
    switch (view) {
      case "no_card":
        return row.stage !== "card_saved";
      case "invited":
        return row.stage === "invited";
      case "saved":
        return row.stage === "card_saved";
    }
  });

  const now = new Date();
  const windowOpen = inviteWindowOpen(now);
  const nextOpeningLabel = describeOpening(nextInviteOpening(now), now);
  const biz = await getBusiness();
  const defaultTemplate = defaultInviteTemplate(biz.name, biz.phoneDisplay);

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-[1800px]">
        <Link href="/invoices" className="text-sm font-semibold text-[#7a5f12]">
          &larr; Invoices
        </Link>
        <h1 className="mt-2 text-2xl font-bold">Ask for a saved card</h1>

        <div className="mt-4 grid grid-cols-3 gap-3">
          <Stat label="Not asked" value={counts.notInvited} />
          <Stat label="Asked" value={counts.invited} />
          <Stat label="Card saved" value={counts.saved} tone="good" />
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          {VIEWS.map((option) => (
            <Link
              key={option.value}
              href={`/invoices/migration?view=${option.value}`}
              className={`rounded-full border border-[#174734] px-3.5 py-1.5 text-sm font-bold ${
                view === option.value ? "bg-[#174734] text-white" : "bg-white text-[#174734]"
              }`}
            >
              {option.label}
            </Link>
          ))}
        </div>

        {!windowOpen && (
          <p className="mt-4 rounded-xl bg-slate-100 p-3 text-sm font-semibold text-slate-700">
            Invites can only be sent between 9am and 6pm Phoenix time. Pick your customers and use
            &quot;Send at 9am&quot; to queue them for {nextOpeningLabel}.
          </p>
        )}

        <ScheduledBatches batches={batchViews} />

        <MigrationTable
          rows={visible}
          scheduledIds={scheduledIds}
          nextOpeningLabel={nextOpeningLabel}
          view={view}
          windowOpen={windowOpen}
          maxPerBatch={MAX_INVITES_PER_BATCH}
          defaultTemplate={defaultTemplate}
        />
      </div>
    </main>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "good" }) {
  return (
    <div className="rounded-2xl bg-white p-3 text-center shadow">
      <p className="text-xs font-bold uppercase tracking-wide text-[#9c7a20]">{label}</p>
      <p className={`mt-1 text-2xl font-bold ${tone === "good" ? "text-green-700" : ""}`}>{value}</p>
    </div>
  );
}
