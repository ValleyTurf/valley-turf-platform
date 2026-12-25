"use client";

// One time bucket on the Reactivation page. The customer cards (each with
// its status buttons and email/text forms) are drawn only once the bucket
// is opened; drawing them all up front made the page 1.5 MB.
import { useState } from "react";
import Link from "@/app/components/Link";
import { ComposeEmailForm } from "@/app/components/ComposeEmailForm";
import { ComposeSmsForm } from "@/app/components/ComposeSmsForm";
import {
  REACTIVATION_STATUS_LABELS,
  REACTIVATION_STATUS_STYLES,
  type ReactivationStatus,
} from "@/lib/reactivation";
import { formatCurrency, formatDateOnly as formatDate, formatNumber } from "@/lib/format";
import { customerName, normalizeInterval, type PipelineEntry } from "./pipeline";

export type ReactivationActions = {
  updateStatus: (formData: FormData) => Promise<void>;
  markContacted: (customerId: string, status: "contacted_email" | "contacted_text") => Promise<void>;
};

export default function ReactivationBucket({
  title,
  subtitle,
  entries,
  actions,
}: {
  title: string;
  subtitle: string;
  entries: PipelineEntry[];
  actions: ReactivationActions;
}) {
  const [open, setOpen] = useState(false);

  return (
    <details
      className="rounded-2xl border border-[#e7e2d5] p-5"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="flex cursor-pointer list-none items-start justify-between gap-4">
        <div>
          <h3 className="text-lg font-bold">{title}</h3>
          <p className="mt-1 text-sm text-[#6b705c]">{subtitle}</p>
        </div>

        <span className="rounded-full bg-[#f7f6f1] px-3 py-1 text-sm font-bold">{entries.length}</span>
      </summary>

      {open && (
        <div className="mt-4 space-y-3">
          {entries.length === 0 ? (
            <p className="rounded-xl bg-[#f7f6f1] p-4 text-sm text-[#6b705c]">No customers in this group.</p>
          ) : (
            entries.map((entry) => <ReactivationCard key={entry.customer.id} entry={entry} actions={actions} />)
          )}
        </div>
      )}
    </details>
  );
}

function ReactivationCard({ entry, actions }: { entry: PipelineEntry; actions: ReactivationActions }) {
  const { customer } = entry;
  const statusStyle = REACTIVATION_STATUS_STYLES[entry.status];
  const interval = normalizeInterval(customer.reactivation_recontact_interval);

  return (
    <div className="rounded-xl bg-[#f7f6f1] p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link
            href={`/customers/${customer.jobber_client_id ?? customer.id}`}
            className="font-bold hover:text-[#9c7a20]"
          >
            {customerName(customer)}
          </Link>

          <p className="mt-1 text-xs text-[#6b705c]">
            {customer.phone || "No phone"} · {customer.email || "No email"}
          </p>

          <p className="mt-1 text-sm text-[#6b705c]">
            {formatNumber(entry.invoiceCount)} invoices ·{" "}
            {formatCurrency(entry.lifetimeRevenue)} lifetime · last invoice{" "}
            {formatDate(entry.latestInvoiceDate)}
            {entry.daysSinceLastInvoice !== null && (
              <> ({formatNumber(entry.daysSinceLastInvoice)} days since last service)</>
            )}{" "}
            · {customer.reactivation_contact_attempts ?? 0} attempts
          </p>

          {customer.reactivation_next_follow_up_at && (
            <p className="mt-1 text-sm text-[#6b705c]">
              Follow up {formatDate(customer.reactivation_next_follow_up_at)}
              {interval && (
                <span className="ml-1 text-xs text-[#9c7a20]">
                  ({interval})
                </span>
              )}
            </p>
          )}
        </div>

        <span
          className="inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold"
          style={statusStyle}
        >
          {REACTIVATION_STATUS_LABELS[entry.status]}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        <StatusButton action={actions.updateStatus} customerId={customer.id} status="contacted_email" label="Emailed" />
        <StatusButton action={actions.updateStatus} customerId={customer.id} status="contacted_text" label="Texted" />
        <StatusButton action={actions.updateStatus} customerId={customer.id} status="follow_up_3mo" label="Reach Out 3mo" />
        <StatusButton action={actions.updateStatus} customerId={customer.id} status="follow_up_6mo" label="Reach Out 6mo" />
        <StatusButton
          action={actions.updateStatus}
          customerId={customer.id}
          status="scheduled"
          label="Cleaning Scheduled"
          tone="positive"
        />
        <StatusButton
          action={actions.updateStatus}
          customerId={customer.id}
          status="not_interested"
          label="Not Interested"
          tone="negative"
        />
        <StatusButton action={actions.updateStatus} customerId={customer.id} status="removed" label="Remove" tone="negative" />

        {customer.jobber_client_id && (
          <>
            <ComposeEmailForm
              jobberClientId={customer.jobber_client_id}
              onSent={actions.markContacted.bind(
                null,
                customer.id,
                "contacted_email"
              )}
            />
            <ComposeSmsForm
              jobberClientId={customer.jobber_client_id}
              onSent={actions.markContacted.bind(
                null,
                customer.id,
                "contacted_text"
              )}
            />
          </>
        )}

        <Link
          href={`/customers/${customer.jobber_client_id ?? customer.id}`}
          className="inline-flex whitespace-nowrap rounded-lg bg-[#174734] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#226246]"
        >
          View Customer
        </Link>
      </div>
    </div>
  );
}

function StatusButton({
  action,
  customerId,
  status,
  label,
  tone = "neutral",
}: {
  action: ReactivationActions["updateStatus"];
  customerId: string;
  status: ReactivationStatus;
  label: string;
  tone?: "neutral" | "positive" | "negative";
}) {
  const toneClasses =
    tone === "positive"
      ? "border-[#166534] text-[#166534] hover:bg-[#166534] hover:text-white"
      : tone === "negative"
        ? "border-[#991b1b] text-[#991b1b] hover:bg-[#991b1b] hover:text-white"
        : "border-[#d8d3c6] text-[#174734] hover:border-[#174734] hover:bg-[#174734] hover:text-white";

  return (
    <form action={action}>
      <input type="hidden" name="customer_id" value={customerId} />
      <input type="hidden" name="status" value={status} />

      <button
        type="submit"
        className={`whitespace-nowrap rounded-lg border bg-white px-2.5 py-1.5 text-xs font-bold transition ${toneClasses}`}
      >
        {label}
      </button>
    </form>
  );
}
