// Sends review requests by itself each morning, if turned on in Settings >
// Notifications. Off by default: Ryan sends them himself from Marketing >
// Reviews (2026-12-31). When it's on, it works through the same list with
// the same rules (lib/reviewAsks.ts): each customer once a year at most, a
// few a day, and it leaves anyone with an overdue invoice, a low rating or a
// message since the visit for a person to decide.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { phoenixToday } from "@/lib/phoenixDate";
import { askForReview, loadReadyToAsk, loadReviewStatuses } from "@/lib/reviewAsks";

const MOST_A_DAY = 5;

export type SendReviewRequestsResult = {
  enabled: boolean;
  visitsConsidered: number;
  requestsSent: number;
  errors: string[];
};

export async function sendDueReviewRequests(): Promise<SendReviewRequestsResult> {
  const result: SendReviewRequestsResult = { enabled: false, visitsConsidered: 0, requestsSent: 0, errors: [] };

  const { data: settings, error } = await supabaseServer
    .from("review_request_settings")
    .select("enabled, days_after_visit")
    .eq("id", 1)
    .maybeSingle();
  if (error) {
    result.errors.push(`Couldn't load review request settings: ${error.message}`);
    return result;
  }
  if (!settings?.enabled) return result;
  result.enabled = true;

  const { rows, ready } = await loadReviewStatuses();
  // Without the table there's no record of who was asked.
  if (!ready) {
    result.errors.push("Run migration 175 in Supabase first.");
    return result;
  }

  const lastDay = phoenixToday(new Date(Date.now() - (settings.days_after_visit as number) * 86_400_000));
  const due = (await loadReadyToAsk(rows, 14)).filter((customer) => customer.visitDay <= lastDay && !customer.overdue && !customer.wroteSince && !customer.lowRating);
  result.visitsConsidered = due.length;

  for (const customer of due.slice(0, MOST_A_DAY)) {
    const sent = await askForReview(customer.clientId, null, { name: "Automatic" });
    if (sent.ok) result.requestsSent += 1;
    else result.errors.push(`${customer.name}: ${sent.error}`);
  }

  return result;
}
