// Leads & Quotes: one line per person (Ryan, 2027-01-01). Replaces the
// separate Leads and Quotes pages. /quotes shows it too, for anyone whose
// role has Quotes but not Leads, and so old links keep working.
import { Tile } from "@/app/components/Cards";
import { PlusIcon } from "@/app/components/icons";
import Link from "@/app/components/Link";
import { PageHeader, PageShell, buttonClass } from "@/app/components/ui";
import { getCurrentUser } from "@/lib/currentUser";
import { formatCurrency } from "@/lib/format";
import { loadLeadsAndQuotes, PERIOD_DAYS } from "@/lib/leadsAndQuotes";
import type { SectionKey } from "@/lib/leadsAndQuotesLogic";
import { isPathAllowedForRole } from "@/lib/permissionRules";
import { getRolePermissions } from "@/lib/permissions";
import PeopleLists from "./PeopleLists";
import QuoteSpeedTile from "./QuoteSpeedTile";

export type LeadsQuotesParams = { q?: string; status?: string };

const quotesCount = (many: number) => `${many} quote${many === 1 ? "" : "s"}`;

export default async function LeadsQuotesPage({ params }: { params: LeadsQuotesParams }) {
  const [user, permissions] = await Promise.all([getCurrentUser(), getRolePermissions()]);
  const allowed = (href: string) => Boolean(user && isPathAllowedForRole(href, user.role, permissions));
  const can = { leads: allowed("/leads"), quotes: allowed("/quotes") };
  const { people, speed, totals, error } = await loadLeadsAndQuotes(can);

  const needsYou = people.filter((person) => person.needsYou).length;
  const waiting = people.filter((person) => person.state === "sent");
  const waitingFor = waiting.reduce((total, person) => total + (person.price ?? 0), 0);
  // "Accepted" in an old link or the morning email opens that section.
  const open = (["accepted", "expired", "declined"] as SectionKey[]).find((key) => key === params.status) ?? null;

  return (
    <PageShell>
      <PageHeader
        kicker="Jobs"
        title="Leads & Quotes"
        actions={
          can.quotes && (
            <>
              <Link href="/quotes/new" className={buttonClass("primary")}>
                <PlusIcon size={16} /> New Quote
              </Link>
              <Link href="/quotes/pricing" className={buttonClass("secondary")}>
                Manage Pricing
              </Link>
            </>
          )
        }
      />

      <section className={`grid grid-cols-2 gap-2 sm:gap-3 ${can.leads ? "xl:grid-cols-5" : "lg:grid-cols-4"}`}>
        <Tile label="Needs You" value={String(needsYou)} note={needsYou === 0 ? "All caught up" : "Waiting on you"} />
        <Tile
          label="Waiting on a Reply"
          value={can.quotes ? formatCurrency(waitingFor) : String(waiting.length)}
          note={`${quotesCount(waiting.length)} out`}
        />
        <Tile
          label="Accepted"
          value={can.quotes ? formatCurrency(totals.acceptedTotal) : String(totals.acceptedCount)}
          note={`${totals.acceptedCount} in the last ${PERIOD_DAYS} days`}
        />
        <Tile
          label="Close Rate"
          value={totals.closed === 0 ? "-" : `${Math.round((totals.closedAccepted / totals.closed) * 100)}%`}
          note={`${totals.closedAccepted} of ${totals.closed}, last ${PERIOD_DAYS} days`}
        />
        {can.leads && <QuoteSpeedTile speed={speed} days={PERIOD_DAYS} />}
      </section>

      {error && (
        <p className="rounded-2xl border border-red-200 bg-white p-4 text-sm font-semibold text-red-700">
          Some of this couldn&apos;t be loaded: {error}
        </p>
      )}

      <PeopleLists
        // A new search from the address bar starts the list over.
        key={`${params.q ?? ""}|${open}`}
        people={people}
        startSearch={params.q ?? ""}
        startOpen={open}
        can={{ ...can, customers: allowed("/customers"), jobs: allowed("/jobs"), messages: allowed("/messages"), campaigns: allowed("/campaigns") }}
      />
    </PageShell>
  );
}
