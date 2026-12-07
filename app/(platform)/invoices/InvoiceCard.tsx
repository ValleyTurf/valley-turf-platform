"use client";

// One card per completed-but-not-yet-invoiced visit. A client island
// (not a plain <form action>) for the same reason my-day's VisitTimer
// is: needs inline error/success feedback without a full page
// navigation, and calls the Server Action directly via useTransition.
import { useState, useTransition } from "react";
import { createInvoice, dismissVisitInvoice, undoDismissVisitInvoice } from "./actions";

const DUE_OPTIONS: { label: string; value: number }[] = [
  { label: "Due on Receipt", value: 0 },
  { label: "Net 15", value: 15 },
  { label: "Net 30", value: 30 },
  { label: "Net 60", value: 60 },
];

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(value);
}

export type ReadyToInvoiceVisit = {
  jobber_visit_id: string;
  jobber_client_id: string | null;
  customer_name: string | null;
  job_number: string | null;
  title: string | null;
  start_at: string | null;
  completed_at: string | null;
};

function formatDate(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Phoenix",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

// Same "{Customer} - {Service}" convention used on /schedule, /my-day,
// and /job-costs — strip the leading customer segment so the default
// line item name reads as a service, not a repeat of the customer name.
function visitServiceLabel(title: string | null): string | null {
  const trimmed = (title ?? "").trim();
  if (!trimmed) return null;

  const separatorIndex = trimmed.indexOf(" - ");
  if (separatorIndex === -1) return trimmed;

  const service = trimmed.slice(separatorIndex + 3).trim();
  return service || trimmed;
}

type LineItemDraft = {
  description: string;
  quantity: string;
  unitPrice: string;
  // Free-text sub-list (one included service per line) shown as bullets
  // under the description on the PDF -- e.g. a "Quarterly Cleaning
  // 1000-1250" line item's Turf Fluff Up / Debris Removal / ... list.
  // Seeded from Jobber's own line-item description when the job has one.
  details: string;
};

function formatLineItemsSummary(items: LineItemDraft[]): string {
  return items
    .map((item) => item.description.trim())
    .filter(Boolean)
    .join(", ");
}

export default function InvoiceCard({
  visit,
  directCost,
  suggestedLineItems,
}: {
  visit: ReadyToInvoiceVisit;
  directCost: number;
  suggestedLineItems: {
    description: string;
    quantity: number;
    unitPrice: number;
    details: string | null;
  }[];
}) {
  const [isPending, startTransition] = useTransition();
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Double-billing guard: this customer already paid Jobber this month.
  const [overlapWarning, setOverlapWarning] = useState<string | null>(null);
  const [success, setSuccess] = useState<{
    invoiceNumber: string | null;
    jobberWebUri: string | null;
    autopayCharged?: boolean;
    delivered?: boolean;
  } | null>(null);

  // "Invoiced in Jobber" -- a manual escape hatch for customers whose
  // Jobber-side monthly billing links its invoice to the wrong visit
  // (see migration 078's header comment), so this app's automatic
  // linking can never clear their current visit off this list on its
  // own even after Jobber really has billed and been paid for it.
  // Separate from `success` above (that's this app creating a real
  // invoice; this is staff attesting one already exists in Jobber).
  const [isDismissPending, startDismissTransition] = useTransition();
  const [dismissed, setDismissed] = useState(false);
  const [dismissError, setDismissError] = useState<string | null>(null);

  function dismissAsInvoicedInJobber() {
    setDismissError(null);
    startDismissTransition(async () => {
      const result = await dismissVisitInvoice(visit.jobber_visit_id);

      if (result.error) {
        setDismissError(result.error);
        return;
      }

      setDismissed(true);
    });
  }

  function undoDismiss() {
    setDismissError(null);
    startDismissTransition(async () => {
      const result = await undoDismissVisitInvoice(visit.jobber_visit_id);

      if (result.error) {
        setDismissError(result.error);
        return;
      }

      setDismissed(false);
    });
  }

  const defaultTitle = visitServiceLabel(visit.title) ?? "Service";

  // Seeded from the job's own Jobber line items when it has any (so a
  // job with, say, "Turf Cleaning" + "Infill Refresh" shows up as two
  // rows instead of one lump price) -- falls back to a single blank row
  // named after the visit when Jobber only ever had one flat price.
  const [lineItems, setLineItems] = useState<LineItemDraft[]>(() =>
    suggestedLineItems.length > 0
      ? suggestedLineItems.map((item) => ({
          description: item.description,
          quantity: String(item.quantity),
          unitPrice: String(item.unitPrice),
          details: item.details ?? "",
        }))
      : [{ description: defaultTitle, quantity: "1", unitPrice: "", details: "" }]
  );
  const [subject, setSubject] = useState(
    `${visit.customer_name ?? "Customer"} — ${defaultTitle}`
  );
  // Ryan (2026-09-15): every new invoice should default to Due on
  // Receipt rather than a net term -- staff can still pick a longer
  // term from the dropdown (DUE_OPTIONS above) when a customer
  // actually needs one.
  const [dueNetDays, setDueNetDays] = useState(0);

  const total = lineItems.reduce((sum, item) => {
    const qty = Number(item.quantity);
    const price = Number(item.unitPrice);
    return sum + (Number.isFinite(qty) && Number.isFinite(price) ? qty * price : 0);
  }, 0);

  function updateLineItem(index: number, patch: Partial<LineItemDraft>) {
    setLineItems((prev) =>
      prev.map((item, i) => (i === index ? { ...item, ...patch } : item))
    );
  }

  function addLineItem() {
    setLineItems((prev) => [
      ...prev,
      { description: "", quantity: "1", unitPrice: "", details: "" },
    ]);
  }

  function removeLineItem(index: number) {
    setLineItems((prev) => prev.filter((_, i) => i !== index));
  }

  function submit(markSent: boolean, allowJobberOverlap = false) {
    setError(null);
    setOverlapWarning(null);

    const parsedLineItems = lineItems.map((item) => ({
      description: item.description.trim(),
      quantity: Number(item.quantity),
      unitPrice: Number(item.unitPrice),
      details: item.details.trim() || null,
    }));

    if (parsedLineItems.some((item) => !item.description)) {
      setError("Every line item needs a description.");
      return;
    }

    if (parsedLineItems.some((item) => !Number.isFinite(item.quantity) || item.quantity <= 0)) {
      setError("Every line item needs a valid quantity.");
      return;
    }

    if (parsedLineItems.some((item) => !Number.isFinite(item.unitPrice) || item.unitPrice <= 0)) {
      setError("Enter a valid price for every line item.");
      return;
    }

    if (!visit.jobber_client_id) {
      setError("This visit has no linked customer — can't invoice it here.");
      return;
    }

    startTransition(async () => {
      const result = await createInvoice({
        visitId: visit.jobber_visit_id,
        clientId: visit.jobber_client_id!,
        customerName: visit.customer_name,
        lineItems: parsedLineItems,
        cost: directCost > 0 ? directCost : null,
        subject,
        dueNetDays,
        markSent,
        allowJobberOverlap,
      });

      if (result.error) {
        setError(result.error);
        return;
      }

      if (result.jobberOverlap) {
        setOverlapWarning(result.jobberOverlap.message);
        return;
      }

      setSuccess({
        invoiceNumber: result.invoiceNumber,
        jobberWebUri: result.jobberWebUri,
        autopayCharged: result.autopayCharged,
        delivered: result.delivered,
      });
    });
  }

  if (dismissed) {
    return (
      <article className="rounded-2xl border border-[#e2e6e0] bg-[#f6f7f4] p-4 shadow">
        <p className="font-bold text-[#56655c]">Marked as invoiced in Jobber</p>
        <p className="mt-1 text-sm text-[#6b705c]">
          {visit.customer_name} — {visitServiceLabel(visit.title) ?? defaultTitle}
        </p>
        <p className="mt-1 text-xs text-[#6b705c]">
          Removed from this list. No invoice was created here.
        </p>

        {dismissError && (
          <p className="mt-2 text-xs font-semibold text-red-600">{dismissError}</p>
        )}

        <button
          type="button"
          disabled={isDismissPending}
          onClick={undoDismiss}
          className="mt-2 text-xs font-semibold text-[#9c7a20] hover:underline disabled:opacity-60"
        >
          {isDismissPending ? "Undoing…" : "Undo"}
        </button>
      </article>
    );
  }

  if (success) {
    return (
      <article className="rounded-2xl border border-green-200 bg-green-50 p-4 shadow">
        <p className="font-bold text-green-800">
          Invoice {success.invoiceNumber ? `#${success.invoiceNumber}` : ""}{" "}
          created
        </p>
        <p className="mt-1 text-sm text-green-700">
          {visit.customer_name} — {formatLineItemsSummary(lineItems) || defaultTitle}
        </p>
        {success.autopayCharged && (
          <p className="mt-2 text-xs font-semibold text-green-800">
            Charged automatically via autopay — a receipt was sent.
          </p>
        )}
        {!success.autopayCharged && success.delivered && (
          <p className="mt-2 text-xs font-semibold text-green-800">
            Sent to the customer by email/text.
          </p>
        )}
        {!success.autopayCharged && success.delivered === false && (
          <p className="mt-2 text-xs font-semibold text-amber-700">
            Invoice created, but delivery failed — check the customer&apos;s email/phone on file.
          </p>
        )}
      </article>
    );
  }

  return (
    <article className="rounded-2xl bg-white p-4 shadow">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold">{visit.customer_name || "—"}</p>
          <p className="mt-0.5 text-xs text-[#6b705c]">
            {formatDate(visit.completed_at ?? visit.start_at)}
            {visit.job_number ? ` · Job #${visit.job_number}` : ""}
          </p>
          {visitServiceLabel(visit.title) && (
            <p className="text-xs text-[#6b705c]">
              {visitServiceLabel(visit.title)}
            </p>
          )}
        </div>

        {directCost > 0 && (
          <span className="shrink-0 rounded-full bg-[#f0f0ec] px-2 py-1 text-[10px] font-bold text-[#6b705c]">
            Direct cost {formatCurrency(directCost)}
          </span>
        )}
      </div>

      {!expanded ? (
        <div className="mt-3 space-y-2">
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="w-full rounded-xl border border-[#174734] px-4 py-2.5 text-sm font-bold transition hover:bg-[#f7f6f1]"
          >
            Create Invoice
          </button>

          <button
            type="button"
            disabled={isDismissPending}
            onClick={dismissAsInvoicedInJobber}
            className="w-full text-center text-xs font-semibold text-[#9c7a20] hover:underline disabled:opacity-60"
          >
            {isDismissPending ? "Marking…" : "Already invoiced in Jobber — remove from this list"}
          </button>

          {dismissError && (
            <p className="text-xs font-semibold text-red-600">{dismissError}</p>
          )}
        </div>
      ) : (
        <div className="mt-3 space-y-3 border-t border-[#f0eee6] pt-3">
          <div>
            <span className="text-xs font-bold text-[#9c7a20]">
              Line items — by type of cleaning
            </span>

            <div className="mt-1 space-y-3">
              {lineItems.map((item, index) => (
                <div key={index} className="space-y-1">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={item.description}
                      onChange={(e) => updateLineItem(index, { description: e.target.value })}
                      placeholder="Service"
                      className="min-w-0 flex-1 rounded-lg border border-[#d9d4c6] px-3 py-2.5 text-base outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
                    />
                    <input
                      type="number"
                      inputMode="numeric"
                      min="1"
                      value={item.quantity}
                      onChange={(e) => updateLineItem(index, { quantity: e.target.value })}
                      className="w-14 shrink-0 rounded-lg border border-[#d9d4c6] px-2 py-2.5 text-center text-base outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
                    />
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0"
                      value={item.unitPrice}
                      onChange={(e) => updateLineItem(index, { unitPrice: e.target.value })}
                      placeholder="0.00"
                      className="w-24 shrink-0 rounded-lg border border-[#d9d4c6] px-2 py-2.5 text-base outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
                    />
                    {lineItems.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeLineItem(index)}
                        aria-label="Remove line item"
                        className="shrink-0 rounded-lg px-2 text-lg font-bold text-[#9c7a20] hover:bg-[#f7f6f1]"
                      >
                        ×
                      </button>
                    )}
                  </div>

                  <textarea
                    value={item.details}
                    onChange={(e) => updateLineItem(index, { details: e.target.value })}
                    placeholder="Included services shown as bullets on the invoice (optional) — one per line, e.g. Turf Fluff Up"
                    rows={2}
                    className="w-full rounded-lg border border-[#d9d4c6] px-3 py-2 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
                  />
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={addLineItem}
              className="mt-2 text-xs font-semibold text-[#9c7a20] hover:underline"
            >
              + Add line item
            </button>

            <p className="mt-2 text-sm font-bold">
              Total: {formatCurrency(total)}
            </p>
          </div>

          <label className="block">
            <span className="text-xs font-bold text-[#9c7a20]">Subject</span>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#d9d4c6] px-3 py-2.5 text-base outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
            />
          </label>

          <label className="block">
            <span className="text-xs font-bold text-[#9c7a20]">Due</span>
            <select
              value={dueNetDays}
              onChange={(e) => setDueNetDays(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-[#d9d4c6] bg-white px-3 py-2.5 text-base outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
            >
              {DUE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          {error && (
            <p className="text-xs font-semibold text-red-600">{error}</p>
          )}

          {overlapWarning && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              <p className="font-bold">Possible double billing</p>
              <p className="mt-1">{overlapWarning}</p>
              <p className="mt-1 text-xs">Nothing has been created or charged yet.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => submit(true, true)}
                  className="rounded-lg bg-[#174734] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-60"
                >
                  Create &amp; send anyway
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => submit(false)}
                  className="rounded-lg border border-[#174734] px-3 py-1.5 text-xs font-bold disabled:opacity-60"
                >
                  Save as draft instead
                </button>
                <button
                  type="button"
                  onClick={() => setOverlapWarning(null)}
                  className="rounded-lg px-3 py-1.5 text-xs font-bold text-[#6b705c]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              disabled={isPending}
              onClick={() => submit(false)}
              className="flex-1 rounded-xl border border-[#174734] px-4 py-2.5 text-sm font-bold transition hover:bg-[#f7f6f1] disabled:opacity-60"
            >
              {isPending ? "Saving…" : "Save Draft"}
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={() => submit(true)}
              className="flex-1 rounded-xl bg-[#174734] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#226246] disabled:opacity-60"
            >
              {isPending ? "Sending…" : "Create & Send"}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setExpanded(false)}
            className="w-full text-center text-xs font-semibold text-[#9c7a20] hover:underline"
          >
            Cancel
          </button>
        </div>
      )}
    </article>
  );
}
