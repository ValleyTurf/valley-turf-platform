// Backs every predictive customer search box in the app (the global
// search bar in app/(platform)/layout.tsx, the /customers list, and the
// /job-costs visit search) -- one endpoint, one ranking, so "type a
// name, see matches" behaves the same everywhere instead of three
// separate hand-rolled queries drifting apart over time.
//
// Not in proxy.ts's PUBLIC_PATHS or CRON_PATHS, so it gets the same
// staff-session gate as any other page -- this is only ever called from
// inside the authenticated app, never from a public/unauthenticated
// surface.
import { NextRequest, NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase-server";
import { getAccess } from "@/lib/access";
import { theirCustomerIds } from "@/lib/theirCustomers";
import { addressPattern, escapeSearchValue, phonePatterns } from "@/lib/searchUtils";

export const dynamic = "force-dynamic";

type CustomerRow = {
  jobber_client_id: string | null;
  full_name: string | null;
  company_name: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  state: string | null;
  address_line_1: string | null;
};

export type CustomerSearchResult = {
  jobberClientId: string;
  name: string;
  detail: string;
};

// Keep this tiny -- it's a live-as-you-type dropdown, not a results
// page. Anyone who needs more than a handful of matches already has the
// full paginated search on /customers.
const RESULT_LIMIT = 8;

export async function GET(request: NextRequest) {
  const query = (request.nextUrl.searchParams.get("q") ?? "").trim();

  // Bail before hitting the DB at all for 0-1 character queries -- those
  // match too broadly to be useful and would just be wasted round trips
  // fired on every keystroke.
  if (query.length < 2) {
    return NextResponse.json({ results: [] });
  }

  // Everyone, for a login that can look everyone up or needs to pick anyone to
  // do its work; otherwise only the customers on their own visits.
  const { user, can } = await getAccess();
  const everyone = (["customers_all", "jobs_edit", "messages_send", "quotes_edit", "job_costs", "invoices"] as const).some(can);
  const theirs = everyone ? null : user && can("customers") ? await theirCustomerIds(user.id) : new Set<string>();
  const mine = (row: CustomerRow) => theirs === null || (row.jobber_client_id !== null && theirs.has(row.jobber_client_id));
  const readLimit = theirs === null ? RESULT_LIMIT : 1000;

  const safeQuery = escapeSearchValue(query);

  const { data, error } = await supabaseServer
    .from("customers")
    .select("jobber_client_id, full_name, company_name, email, phone, city, state, address_line_1")
    .not("jobber_client_id", "is", null)
    .or(
      [
        `full_name.ilike.%${safeQuery}%`,
        `first_name.ilike.%${safeQuery}%`,
        `last_name.ilike.%${safeQuery}%`,
        `company_name.ilike.%${safeQuery}%`,
        `email.ilike.%${safeQuery}%`,
        `phone.ilike.%${safeQuery}%`,
        ...phonePatterns(query).map((pattern) => `phone.ilike.${pattern}`),
      ].join(",")
    )
    .order("full_name", { ascending: true })
    .limit(readLimit);

  if (error) {
    console.error("Customer search failed:", error.message);
    return NextResponse.json({ results: [] }, { status: 500 });
  }

  // Names come first; whatever room is left goes to matching addresses.
  const named = ((data ?? []) as CustomerRow[]).filter(mine);
  const pattern = named.length < RESULT_LIMIT ? addressPattern(query) : null;
  const { data: atAddress } = pattern
    ? await supabaseServer
        .from("customers")
        .select("jobber_client_id, full_name, company_name, email, phone, city, state, address_line_1")
        .not("jobber_client_id", "is", null)
        .ilike("address_line_1", pattern)
        .order("address_line_1", { ascending: true })
        .limit(readLimit)
    : { data: [] };
  const already = new Set(named.map((row) => row.jobber_client_id));
  const byAddress = ((atAddress ?? []) as CustomerRow[]).filter((row) => mine(row) && !already.has(row.jobber_client_id));

  const results: CustomerSearchResult[] = [...named, ...byAddress]
    .slice(0, RESULT_LIMIT)
    .filter((row): row is CustomerRow & { jobber_client_id: string } =>
      Boolean(row.jobber_client_id)
    )
    .map((row) => ({
      jobberClientId: row.jobber_client_id,
      name: row.full_name || row.company_name || "Unnamed Customer",
      detail:
        (byAddress.includes(row) && [row.address_line_1, row.city].filter(Boolean).join(", ")) ||
        (can("show_contact") && [row.email, row.phone].filter(Boolean).join(" · ")) ||
        [row.city, row.state].filter(Boolean).join(", "),
    }));

  return NextResponse.json({ results });
}
