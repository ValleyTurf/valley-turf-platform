"use client";

// Everyone worth winning back: who hasn't been reached, who has, and who's
// due. This used to be split between a card here and its own page.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "@/app/components/Link";
import { CARD, CardRow, OpenCard } from "@/app/components/Cards";
import { ComposeEmailForm } from "@/app/components/ComposeEmailForm";
import { ComposeSmsForm } from "@/app/components/ComposeSmsForm";
import { CHURN_REASONS } from "@/lib/deactivation";
import { formatCurrency, formatDateOnly, formatNumber, formatPercent } from "@/lib/format";
import {
  matchesReactivationFilter,
  REACTIVATION_STATUS_LABELS,
  REACTIVATION_STATUS_STYLES,
  REACTIVATION_TIME_BUCKETS,
  timeBucketForDays,
  type ReactivationFilter,
  type ReactivationStatus,
} from "@/lib/reactivation";
import { saveExclusionReason, setOutreachStatus } from "./actions";

export type OutreachCustomer = {
  id: string;
  clientId: string;
  name: string;
  phone: string | null;
  email: string | null;
  lifetimeRevenue: number;
  invoiceCount: number;
  daysSinceLastInvoice: number | null;
  attempts: number;
  status: ReactivationStatus;
  followUpAt: string | null;
  // The follow-up day is today or already passed.
  isDue: boolean;
};

const FILTERS: { value: ReactivationFilter; label: string }[] = [
  { value: "candidate", label: "New" },
  { value: "contacted", label: "Contacted" },
  { value: "follow_up", label: "Follow Up" },
  { value: "scheduled", label: "Scheduled" },
  { value: "all", label: "All" },
];

export default function ReactivationColumn({
  customers,
  contacted,
  wonBack,
}: {
  customers: OutreachCustomer[];
  // Everyone ever contacted, including people who have since left this list.
  contacted: number;
  wonBack: number;
}) {
  const [filter, setFilter] = useState<ReactivationFilter>("candidate");
  const due = customers.filter((customer) => customer.isDue);
  const shown = customers.filter((customer) => matchesReactivationFilter(customer.status, filter));
  const inBucket = (key: string | null) =>
    shown.filter((customer) => timeBucketForDays(customer.daysSinceLastInvoice ?? -1) === key);
  const older = inBucket(null);

  return (
    <article className="min-w-0 rounded-2xl bg-white p-4 shadow sm:p-5">
      <h2 className="text-lg font-bold">Reactivation Pipeline</h2>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {FILTERS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={filter === option.value}
            onClick={() => setFilter(option.value)}
            className={`rounded-lg px-2.5 py-1.5 text-xs font-bold ${
              filter === option.value ? "bg-[#174734] text-white" : "bg-[#f7f6f1] text-[#6b705c]"
            }`}
          >
            {option.label} {customers.filter((customer) => matchesReactivationFilter(customer.status, option.value)).length}
          </button>
        ))}
      </div>

      <div className="mt-3 space-y-2">
        {due.length > 0 && (
          <>
            <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[#9c7a20]">{due.length} To Follow Up Now</p>
            {due.map((customer) => (
              <div key={customer.id} className={`px-3 py-2 ${CARD}`}>
                <Outreach customer={customer} />
              </div>
            ))}
            <p className="pt-2 text-xs font-semibold uppercase tracking-[0.1em] text-[#9c7a20]">By Last Invoice</p>
          </>
        )}

        {REACTIVATION_TIME_BUCKETS.map((bucket) => (
          <Bucket key={bucket.key} title={bucket.title} subtitle={bucket.subtitle} customers={inBucket(bucket.key)} />
        ))}
        {older.length > 0 && <Bucket title="18+ Months" subtitle="548 or more days since last invoice" customers={older} />}

        {contacted > 0 && (
          <div className={CARD}>
            <CardRow
              title="Won Back"
              sub={`${formatNumber(wonBack)} of ${formatNumber(contacted)} contacted were invoiced again`}
              value={formatPercent(wonBack / contacted)}
            />
          </div>
        )}
      </div>
    </article>
  );
}

// The customers are drawn only once it's opened: each has email and text
// forms, and drawing them all up front made the old page 1.5 MB.
function Bucket({ title, subtitle, customers }: { title: string; subtitle: string; customers: OutreachCustomer[] }) {
  const [open, setOpen] = useState(false);

  return (
    <OpenCard title={title} sub={subtitle} value={formatNumber(customers.length)} onToggle={(event) => setOpen(event.currentTarget.open)}>
      {open && customers.length === 0 && <p className="py-1 text-[#6b705c]">Nobody in this group.</p>}
      {open && customers.length > 0 && (
        <div className="divide-y divide-[#eee9dc]">
          {customers.map((customer) => (
            <div key={customer.id} className="py-2">
              <Outreach customer={customer} />
            </div>
          ))}
        </div>
      )}
    </OpenCard>
  );
}

function Outreach({ customer }: { customer: OutreachCustomer }) {
  const contact = [customer.phone, customer.email].filter(Boolean).join(" · ");
  const facts = [
    customer.daysSinceLastInvoice === null ? "Never invoiced" : `${formatNumber(customer.daysSinceLastInvoice)} days`,
    `${formatNumber(customer.invoiceCount)} ${customer.invoiceCount === 1 ? "invoice" : "invoices"}`,
    customer.attempts > 0 && `contacted ${customer.attempts === 1 ? "once" : `${customer.attempts} times`}`,
    customer.followUpAt && `follow up ${formatDateOnly(customer.followUpAt)}`,
  ].filter(Boolean);

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <Link href={`/customers/${encodeURIComponent(customer.clientId)}`} className="min-w-0 truncate font-bold hover:underline">
          {customer.name}
        </Link>
        <span className="shrink-0 font-bold">{formatCurrency(customer.lifetimeRevenue)}</span>
      </div>
      <p className="mt-1 text-xs text-[#6b705c]">{facts.join(" · ")}</p>
      <p className="mt-0.5 truncate text-xs text-[#6b705c]">{contact || "No phone or email"}</p>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <StatusPicker customer={customer} />
        {customer.email && (
          <ComposeEmailForm
            jobberClientId={customer.clientId}
            buttonLabel="Email"
            onSent={() => setOutreachStatus(customer.id, "contacted_email")}
          />
        )}
        {customer.phone && (
          <ComposeSmsForm
            jobberClientId={customer.clientId}
            buttonLabel="Text"
            onSent={() => setOutreachStatus(customer.id, "contacted_text")}
          />
        )}
      </div>
    </>
  );
}

const STATUS_CHOICES: { value: ReactivationStatus; label: string }[] = [
  { value: "contacted_email", label: "Emailed" },
  { value: "contacted_text", label: "Texted" },
  { value: "follow_up_3mo", label: "Reach out in 3 months" },
  { value: "follow_up_6mo", label: "Reach out in 6 months" },
  { value: "scheduled", label: "Cleaning scheduled" },
  { value: "not_interested", label: "Not interested" },
];

function statusLabel(status: ReactivationStatus): string {
  if (status === "candidate") return "Not contacted";
  return STATUS_CHOICES.find((choice) => choice.value === status)?.label ?? REACTIVATION_STATUS_LABELS[status];
}

// Shows where they stand. Picking something else brings up Save, so a slip
// of the mouse can't take anyone off the list.
function StatusPicker({ customer }: { customer: OutreachCustomer }) {
  const router = useRouter();
  const [picked, setPicked] = useState("");
  const [failed, setFailed] = useState(false);
  const [isPending, startTransition] = useTransition();
  const isNew = customer.status === "candidate";

  function save() {
    const [kind, value] = picked.split(":");
    setFailed(false);
    startTransition(async () => {
      try {
        if (kind === "status") {
          await setOutreachStatus(customer.id, value as ReactivationStatus);
        } else {
          const form = new FormData();
          form.set("jobber_client_id", customer.clientId);
          form.set("exclusion_type", "reactivation");
          form.set("reason", value);
          await saveExclusionReason(form);
        }
        setPicked("");
        router.refresh();
      } catch {
        setFailed(true);
      }
    });
  }

  return (
    <>
      <select
        value={picked}
        disabled={isPending}
        aria-label={`Outreach for ${customer.name}`}
        onChange={(event) => setPicked(event.target.value)}
        style={picked || isNew ? undefined : REACTIVATION_STATUS_STYLES[customer.status]}
        className="w-40 rounded-lg sm:w-44 border border-[#d8d3c6] bg-white px-2 py-1.5 text-xs font-semibold text-[#174734] disabled:opacity-60"
      >
        <option value="">{statusLabel(customer.status)}</option>
        <optgroup label="Update">
          {STATUS_CHOICES.map((choice) => (
            <option key={choice.value} value={`status:${choice.value}`}>
              {choice.label}
            </option>
          ))}
        </optgroup>
        <optgroup label="Take off the list">
          {CHURN_REASONS.filter((reason) => reason.value !== "not_a_cancel").map((reason) => (
            <option key={reason.value} value={`reason:${reason.value}`}>
              {reason.label}
            </option>
          ))}
          <option value="status:removed">Just remove</option>
        </optgroup>
      </select>
      {picked && (
        <button
          type="button"
          onClick={save}
          disabled={isPending}
          className="rounded-lg bg-[#174734] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#226246] disabled:opacity-60"
        >
          {isPending ? "Saving" : "Save"}
        </button>
      )}
      {failed && <span className="text-xs font-semibold text-red-700">Didn&apos;t save. Try again.</span>}
    </>
  );
}
