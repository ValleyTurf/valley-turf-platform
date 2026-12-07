// The line items an invoice for one visit should have: the visit's own
// price override if it has one, otherwise the job's priced line items,
// plus any one-time charges on that visit. Same rules as the Create
// Invoice page (app/(platform)/invoices/create/page.tsx), shared with
// automatic invoicing (lib/autoInvoice.ts).
import "server-only";
import { fetchJobDetails } from "@/lib/jobberJob";
import { fetchVisitOneTimeChargesForVisits } from "@/lib/visitCharges";

export type SuggestedLineItem = {
  description: string;
  quantity: number;
  unitPrice: number;
  details: string | null;
};

// "Smith - Quarterly Turf Cleaning" -> "Quarterly Turf Cleaning".
export function serviceLabelFromTitle(title: string | null): string {
  const trimmed = (title ?? "").trim();
  if (!trimmed) return "Service";
  const index = trimmed.indexOf(" - ");
  return index === -1 ? trimmed : trimmed.slice(index + 3).trim() || trimmed;
}

export async function suggestedLineItemsForVisit(visit: {
  jobber_visit_id: string;
  jobber_job_id: string | null;
  title: string | null;
  price_override: number | string | null;
}): Promise<SuggestedLineItem[]> {
  const base: SuggestedLineItem[] = [];

  if (visit.price_override != null && Number.isFinite(Number(visit.price_override))) {
    base.push({
      description: serviceLabelFromTitle(visit.title),
      quantity: 1,
      unitPrice: Number(visit.price_override),
      details: null,
    });
  } else if (visit.jobber_job_id) {
    const details = await fetchJobDetails(visit.jobber_job_id);
    for (const item of details?.lineItems ?? []) {
      if (item.unitPrice == null || item.unitPrice <= 0) continue;
      base.push({
        description: item.name?.trim() || "Service",
        quantity: 1,
        unitPrice: item.unitPrice,
        details: item.details,
      });
    }
  }

  const charges = (await fetchVisitOneTimeChargesForVisits([visit.jobber_visit_id])).get(visit.jobber_visit_id) ?? [];

  return [
    ...base,
    ...charges.map((charge) => ({ description: charge.name, quantity: 1, unitPrice: charge.unitPrice, details: null })),
  ];
}
