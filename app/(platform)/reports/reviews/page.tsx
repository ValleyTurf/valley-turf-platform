export const dynamic = "force-dynamic";
export const revalidate = 0;

// Google reviews (Ryan, 2026-12-31): who to ask after a visit, who has been
// asked, and who has left one. Nothing is sent without pressing Send. Below
// that, the star ratings customers leave from the invoice email
// (lib/invoiceRatings.ts).
import type { ReactNode } from "react";
import Link from "@/app/components/Link";
import { CARD, CardRow, Fold, OpenCard, Panel } from "@/app/components/Cards";
import { ReviewAsk, UndoReview } from "@/app/components/ReviewAsk";
import { getCurrentUser } from "@/lib/currentUser";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { formatDateOnly } from "@/lib/format";
import { phoenixToday } from "@/lib/phoenixDate";
import { loadReadyToAsk, loadReviewStatuses, type ReadyToAsk } from "@/lib/reviewAsks";
import { reviewStanding, type ReviewStatus } from "@/lib/reviewAsksLogic";
import { selectByIds } from "@/lib/selectByIds";
import { supabaseServer } from "@/lib/supabase-server";
import { listFeaturedReviews } from "@/lib/websiteReviews";
import AddReviewers from "./AddReviewers";
import OnTheWebsite from "./OnTheWebsite";

type Rating = { id: string; jobber_client_id: string | null; customer_name: string | null; invoice_number: string | null; score: number; comment?: string | null; created_at: string };

const FIRST_SHOWN = 12;

function customerLink(clientId: string, name: string) {
  return (
    <Link href={`/customers/${encodeURIComponent(clientId)}`} className="hover:underline">
      {name}
    </Link>
  );
}

// The first dozen, and the rest behind a click.
function Column({ items, empty }: { items: ReactNode[]; empty: string }) {
  if (items.length === 0) return <p className="text-sm text-[#6b705c]">{empty}</p>;
  return (
    <>
      {items.slice(0, FIRST_SHOWN)}
      {items.length > FIRST_SHOWN && (
        <details>
          <summary className="cursor-pointer text-sm font-bold text-[#9c7a20]">{items.length - FIRST_SHOWN} more</summary>
          <div className="mt-2 space-y-2">{items.slice(FIRST_SHOWN)}</div>
        </details>
      )}
    </>
  );
}

export default async function ReviewsPage() {
  const now = new Date();
  const [{ rows: statuses, ready }, onSite, user, ratings] = await Promise.all([
    loadReviewStatuses(),
    listFeaturedReviews(),
    getCurrentUser(),
    fetchAllRows<Rating>((from, to) =>
      supabaseServer.from("invoice_ratings").select("*").order("created_at", { ascending: false }).order("id").range(from, to)
    ),
  ]);

  let toAsk: ReadyToAsk[] = [];
  let problem: string | null = ready ? null : "Run migration 175 in Supabase to turn this on.";
  try {
    toAsk = await loadReadyToAsk(statuses);
  } catch (error) {
    problem = error instanceof Error ? error.message : "Couldn't load finished visits.";
  }

  const names = await selectByIds<{ jobber_client_id: string; full_name: string | null; company_name: string | null }>(
    "customers",
    "jobber_client_id, full_name, company_name",
    "jobber_client_id",
    statuses.map((status) => status.jobber_client_id)
  );
  const nameById = new Map(names.rows.map((customer) => [customer.jobber_client_id, customer.full_name || customer.company_name || "Unnamed Customer"]));
  const nameOf = (status: ReviewStatus) => nameById.get(status.jobber_client_id) ?? "Unnamed Customer";
  const byName = (a: ReviewStatus, b: ReviewStatus) => nameOf(a).localeCompare(nameOf(b));

  const left = statuses.filter((status) => status.left_review).sort(byName);
  const never = statuses.filter((status) => status.never_ask && !status.left_review).sort(byName);
  const asked = statuses
    .filter((status) => reviewStanding(status, now) === "asked")
    .sort((a, b) => (b.last_asked_at ?? "").localeCompare(a.last_asked_at ?? ""));

  const statusCard = (status: ReviewStatus, sub: string, undo = "Undo") => (
    <div key={status.jobber_client_id} className={CARD}>
      <CardRow title={customerLink(status.jobber_client_id, nameOf(status))} sub={sub} value={<UndoReview clientId={status.jobber_client_id} label={undo} />} />
    </div>
  );

  const average = ratings.data.length > 0 ? ratings.data.reduce((sum, rating) => sum + rating.score, 0) / ratings.data.length : null;

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-[1800px]">
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#9c7a20]">Marketing</p>
          <h1 className="mt-2 text-3xl font-bold sm:text-4xl">Reviews</h1>
        </header>

        {problem && <p className="mt-5 rounded-2xl bg-white p-4 text-sm font-bold text-red-700 shadow">{problem}</p>}

        <div className="mt-5 grid items-start gap-5 lg:grid-cols-3">
          <Panel title={`Ready to Ask (${toAsk.length})`}>
            <Column
              empty="Nobody to ask right now."
              items={toAsk.map((customer) => {
                const flags = [customer.lowRating && `Rated ${customer.lowRating} of 5`, customer.overdue && "Invoice overdue", customer.wroteSince && "Wrote since"].filter(Boolean);
                return (
                  <OpenCard
                    key={customer.clientId}
                    title={customer.name}
                    sub={`${formatDateOnly(customer.visitDay)} · ${customer.service}`}
                    value=""
                    note={flags.length > 0 ? <span className="font-bold text-[#b45309]">{flags[0]}</span> : undefined}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-x-3 pt-1 text-xs">
                      <Link href={`/customers/${encodeURIComponent(customer.clientId)}`} className="font-bold text-[#9c7a20] hover:underline">
                        Open Customer
                      </Link>
                      {flags.length > 0 && <span className="font-bold text-[#b45309]">{flags.join(" · ")}</span>}
                    </div>
                    <ReviewAsk clientId={customer.clientId} visitId={customer.visitId} message={customer.message} />
                  </OpenCard>
                );
              })}
            />
          </Panel>

          <Panel title={`Asked (${asked.length})`}>
            <Column empty="Nobody asked yet." items={asked.map((status) => statusCard(status, `Asked ${formatDateOnly(phoenixToday(new Date(status.last_asked_at!)))}`, "Ask Again"))} />
          </Panel>

          <Panel title={`Left a Review (${left.length})`}>
            <AddReviewers />
            <Column empty="Nobody added yet." items={left.map((status) => statusCard(status, status.reviewer_name ? `On Google as ${status.reviewer_name}` : "Google review"))} />
          </Panel>
        </div>

        {user && user.role !== "staff" && (
          <div className="mt-5">
            <Fold open title={`On the Website (${onSite.length})`} status={<span className="hidden text-[#6b705c] sm:inline">The homepage shows the first 3</span>}>
              <OnTheWebsite reviews={onSite} />
            </Fold>
          </div>
        )}

        <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
          <Fold title="Star Ratings From Customers" status={average === null ? "None yet" : `${average.toFixed(1)} of 5, ${ratings.data.length} total`}>
            <div className="mt-3 space-y-2">
              <Column
                empty={ratings.error ? "Couldn't load ratings." : "None yet."}
                items={ratings.data.map((rating) => (
                  <div key={rating.id} className={CARD}>
                    <CardRow
                      title={rating.jobber_client_id ? customerLink(rating.jobber_client_id, rating.customer_name ?? "Customer") : (rating.customer_name ?? "Customer")}
                      sub={`${formatDateOnly(phoenixToday(new Date(rating.created_at)))}${rating.invoice_number ? ` · ${rating.invoice_number}` : ""}`}
                      value={
                        <span className="text-[#d4af37]" aria-label={`${rating.score} out of 5 stars`}>
                          {"★".repeat(rating.score)}
                          <span className="text-[#d8d3c6]">{"★".repeat(5 - rating.score)}</span>
                        </span>
                      }
                    />
                    {rating.comment && <p className="border-t border-[#e7e2d5] px-3 py-2 text-sm">{rating.comment}</p>}
                  </div>
                ))}
              />
            </div>
          </Fold>

          <Fold title="Never Ask" status={never.length}>
            <div className="mt-3 space-y-2">
              <Column empty="Nobody." items={never.map((status) => statusCard(status, "Won't come up to ask"))} />
            </div>
          </Fold>
        </div>
      </div>
    </main>
  );
}
