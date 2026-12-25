// Types and small helpers shared by the Reactivation page (server) and its
// customer cards (browser).
import type { ReactivationStatus, RecontactInterval } from "@/lib/reactivation";

export type Customer = {
  id: string;
  jobber_client_id: string | null;
  first_name: string | null;
  last_name: string | null;
  company_name: string | null;
  email: string | null;
  phone: string | null;
  reactivation_status: string | null;
  reactivation_last_contacted_at: string | null;
  reactivation_next_follow_up_at: string | null;
  reactivation_contact_attempts: number | null;
  reactivation_recontact_interval: string | null;
};

export type PipelineEntry = {
  customer: Customer;
  invoiceCount: number;
  lifetimeRevenue: number;
  latestInvoiceDate: string | null;
  daysSinceLastInvoice: number | null;
  status: ReactivationStatus;
  wonBack: boolean;
};

export function normalizeInterval(raw: string | null): RecontactInterval | null {
  return raw === "3mo" || raw === "6mo" ? raw : null;
}

export function customerName(customer: Customer) {
  const fullName = [customer.first_name, customer.last_name]
    .filter(Boolean)
    .join(" ");

  return fullName || customer.company_name || "Unnamed Customer";
}
