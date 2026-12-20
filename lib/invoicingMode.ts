// Which customers are billed from this app (customers.native_invoicing_enabled,
// migration 048). The Jobber card-on-file check that originally sorted
// customers into native vs Jobber was removed with the Jobber disconnect
// (2026-12-20); the flag itself is still set by hand on Invoices > Routing
// and by the autopay migration tool.
import { fetchAllRows } from "@/lib/fetchAllRows";
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";

export type InvoicingModeSource = "auto_no_card" | "auto_has_card" | "manual";

export type InvoicingModeRow = {
  jobber_client_id: string;
  full_name: string | null;
  native_invoicing_enabled: boolean;
  invoicing_mode_source: InvoicingModeSource | null;
};

// By default only customers never evaluated at all (invoicing_mode_source
// is null) -- so re-running the route after a partial run/timeout is
// free to just pick up where it left off. Pass includeStaleAuto=true to
// also re-check rows the backfill previously set itself (auto_no_card /
// auto_has_card), e.g. if a customer's Jobber card status has since
// changed -- this never touches a staff-set 'manual' row either way.
export async function setInvoicingMode(
  jobberClientId: string,
  nativeEnabled: boolean,
  source: InvoicingModeSource
): Promise<{ error: string | null }> {
  const { error } = await supabaseServer
    .from("customers")
    .update({ native_invoicing_enabled: nativeEnabled, invoicing_mode_source: source })
    .eq("jobber_client_id", jobberClientId);

  return { error: error?.message ?? null };
}

export async function listInvoicingModeRows(): Promise<InvoicingModeRow[]> {
  // Paged: one request returns at most 1000 rows, so with more customers
  // than that the end of the alphabet silently went missing.
  const { data, error } = await fetchAllRows<{
    jobber_client_id: string;
    full_name: string | null;
    native_invoicing_enabled: boolean | null;
    invoicing_mode_source: string | null;
  }>((from, to) =>
    supabaseServer
      .from("customers")
      .select("jobber_client_id, full_name, native_invoicing_enabled, invoicing_mode_source")
      .not("jobber_client_id", "is", null)
      .order("full_name", { ascending: true })
      .order("jobber_client_id", { ascending: true })
      .range(from, to)
  );

  if (error) throw new Error(`Failed reading customers: ${error.message}`);

  return data.map((row) => ({
    jobber_client_id: row.jobber_client_id,
    full_name: row.full_name,
    native_invoicing_enabled: Boolean(row.native_invoicing_enabled),
    invoicing_mode_source: (row.invoicing_mode_source as InvoicingModeSource | null) ?? null,
  }));
}
