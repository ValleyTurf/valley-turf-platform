// Shared by the daily email and the Leads & Quotes page.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";

export type QuoteWithoutJob = {
  id: string;
  quote_number: string | null;
  recipient_name: string | null;
  recipient_email: string | null;
  recipient_phone: string | null;
  price_total: number | string | null;
  customer_id: string | null;
  responded_at: string | null;
  created_at: string | null;
};

// Accepted quotes that never got a job -- attemptQuoteJobConversion runs
// automatically the moment a quote is marked accepted
// (app/(platform)/quotes/actions.ts), so anything still sitting here
// either failed conversion (job_creation_error set) or is a quote that
// was accepted before that automation existed.
//
// A quote only has jobber_job_id when the conversion above created the
// job. If the job was scheduled by hand instead (a person adding it from
// the customer page), the quote stays "accepted, no job" forever even
// though the work is booked or done. So a quote is only reported when
// that customer has no visit on or after the day the quote was accepted.
export async function listAcceptedWithoutJob(): Promise<QuoteWithoutJob[]> {
  const { data } = await supabaseServer
    .from("quotes")
    .select(
      "id, quote_number, recipient_name, recipient_email, recipient_phone, price_total, customer_id, responded_at, created_at"
    )
    .eq("status", "accepted")
    .is("jobber_job_id", null);

  const candidates = (data ?? []) as QuoteWithoutJob[];

  // Quotes written for a lead have no customer_id; find the customer the
  // lead became by matching the email or phone on the quote.
  const clientIdFor = new Map<QuoteWithoutJob, string>();
  for (const quote of candidates) {
    if (quote.customer_id) {
      clientIdFor.set(quote, quote.customer_id);
      continue;
    }

    const email = quote.recipient_email?.trim().toLowerCase();
    const phoneDigits = quote.recipient_phone?.replace(/\D/g, "").slice(-10);

    if (email) {
      const { data: byEmail } = await supabaseServer
        .from("customers")
        .select("jobber_client_id")
        .ilike("email", email)
        .not("jobber_client_id", "is", null)
        .limit(1);
      const id = byEmail?.[0]?.jobber_client_id as string | undefined;
      if (id) {
        clientIdFor.set(quote, id);
        continue;
      }
    }

    if (phoneDigits && phoneDigits.length === 10) {
      const { data: byPhone } = await supabaseServer
        .from("customers")
        .select("jobber_client_id")
        .ilike("phone", `%${phoneDigits.slice(0, 3)}%${phoneDigits.slice(3, 6)}%${phoneDigits.slice(6)}`)
        .not("jobber_client_id", "is", null)
        .limit(1);
      const id = byPhone?.[0]?.jobber_client_id as string | undefined;
      if (id) clientIdFor.set(quote, id);
    }
  }

  const quotes: QuoteWithoutJob[] = [];
  for (const quote of candidates) {
    const clientId = clientIdFor.get(quote);
    const acceptedAt = quote.responded_at ?? quote.created_at;

    if (clientId && acceptedAt) {
      const { data: visits } = await supabaseServer
        .from("jobber_visits")
        .select("jobber_visit_id")
        .eq("jobber_client_id", clientId)
        .gte("start_at", acceptedAt)
        .limit(1);

      if ((visits ?? []).length > 0) continue;
    }

    quotes.push(quote);
  }

  return quotes;
}
