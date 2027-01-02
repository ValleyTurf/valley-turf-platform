export const dynamic = "force-dynamic";

// One link or QR code: the code itself, what it brought in, who left their
// info, and every tap. Opened from Marketing Analytics.
import { getAccess } from "@/lib/access";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import Link from "@/app/components/Link";
import { Chevron, Tile } from "@/app/components/Cards";
import { Badge } from "@/app/components/ui";
import { getCampaignRoi } from "@/lib/campaignRoi";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { formatCurrency, formatNumber } from "@/lib/format";
import { isPhone } from "@/lib/marketingReturnLogic";
import { phoenixToday, phoenixDayOf } from "@/lib/phoenixDate";
import { shortDay } from "@/lib/shortDay";
import { supabaseServer } from "@/lib/supabase-server";
import CampaignView from "./CampaignView";

type Scan = { id: string; scanned_at: string; city: string | null; region: string | null; country: string | null; user_agent: string | null };
type Lead = {
  id: string;
  created_at: string;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  email: string | null;
  status: string | null;
};

const FIRST = 6;
const LINE = "flex flex-wrap items-center gap-x-3 gap-y-0.5 border-t border-[#eee9dc] py-2.5 text-sm";

const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { timeZone: "America/Phoenix", hour: "numeric", minute: "2-digit" });
const place = (scan: Scan) =>
  [scan.city, scan.region, scan.country === "US" ? null : scan.country].filter(Boolean).join(", ") ||
  (scan.country === "US" ? "United States" : "Place not known");
const device = (userAgent: string | null) =>
  /iPad/i.test(userAgent ?? "")
    ? "iPad"
    : /iPhone/i.test(userAgent ?? "")
      ? "iPhone"
      : /Android/i.test(userAgent ?? "")
        ? "Android"
        : isPhone(userAgent)
          ? "Phone"
          : "Computer";

export default async function CampaignPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const contact = (await getAccess()).can("show_contact");
  const { data: campaign } = await supabaseServer.from("campaigns").select("*").eq("slug", slug).maybeSingle();
  if (!campaign) notFound();

  const [scans, leadResult] = await Promise.all([
    fetchAllRows<Scan>((from, to) =>
      supabaseServer
        .from("scans")
        .select("id, scanned_at, city, region, country, user_agent")
        .eq("campaign_id", campaign.id)
        .order("scanned_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
    supabaseServer
      .from("leads")
      .select("id, created_at, first_name, last_name, phone, email, status")
      .eq("campaign_id", campaign.id)
      .order("created_at", { ascending: false }),
  ]);
  const problem = scans.error ?? leadResult.error;
  if (problem) throw new Error(`Couldn't load this campaign: ${problem.message}`);

  const leads = (leadResult.data ?? []) as Lead[];
  // Matching to customers reads every customer and invoice, so only when
  // somebody left their info.
  const roi = leads.length > 0 ? await getCampaignRoi(campaign.id) : null;
  const customers = roi?.matchedCustomers ?? [];
  const spend = Number(campaign.spend ?? 0) || 0;
  const revenue = roi?.revenue ?? 0;
  const phones = scans.data.filter((scan) => isPhone(scan.user_agent));
  const computers = scans.data.filter((scan) => !isPhone(scan.user_agent));
  const today = phoenixToday();
  const when = (iso: string) => shortDay(phoenixDayOf(iso), today);

  // Someone who left their info twice is one line.
  const matched = new Set(customers.flatMap((customer) => customer.leadIds));
  const people = [
    ...customers.map((customer) => {
      const lead = leads.find((row) => customer.leadIds.includes(row.id));
      return {
        key: customer.jobberClientId,
        name: customer.fullName,
        href: `/customers/${encodeURIComponent(customer.jobberClientId)}`,
        since: customer.firstTouch,
        lead,
        revenue: customer.revenue,
      };
    }),
    ...leads
      .filter((lead) => !matched.has(lead.id))
      .map((lead) => ({ key: lead.id, name: null, href: null, since: lead.created_at, lead, revenue: null })),
  ].sort((a, b) => b.since.localeCompare(a.since));

  const tap = (scan: Scan) => (
    <div key={scan.id} className={LINE}>
      <b className="tabular-nums">
        {when(scan.scanned_at)}, {clock(scan.scanned_at)}
      </b>
      <span>{place(scan)}</span>
      <span className="ml-auto text-[13px] text-[#6b705c]">{device(scan.user_agent)}</span>
    </div>
  );

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-[1800px]">
        <CampaignView
          key={campaign.slug}
          id={campaign.id}
          retired={Boolean(campaign.retired_at)}
          values={{
            channel: campaign.channel === "social" ? "social" : "qr",
            name: campaign.alias || campaign.name,
            firstName: campaign.alias ? campaign.name : null,
            slug: campaign.slug,
            destination: campaign.destination,
            spend,
            captureLeads: Boolean(campaign.capture_leads),
          }}
        >
          <section className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-5 [&>:last-child]:col-span-2 sm:[&>:last-child]:col-span-1">
            <Tile label="Phone Taps" value={formatNumber(phones.length)} note={phones[0] ? `Last ${when(phones[0].scanned_at)}` : "None yet"} />
            <Tile label="Leads" value={formatNumber(leads.length)} note="Left their info" />
            <Tile label="Customers" value={formatNumber(customers.length)} note="Matched to a customer" />
            <Tile label="Revenue" value={formatCurrency(revenue)} note="Since their first tap" />
            <Tile
              label="Return"
              value={spend > 0 ? `${revenue >= spend ? "+" : ""}${Math.round(((revenue - spend) / spend) * 100)}%` : "-"}
              note={spend > 0 ? `${formatCurrency(spend)} spent` : "No spend entered"}
            />
          </section>

          <Box title="People">
            {people.map((person) => (
              <div key={person.key} className={LINE}>
                <div className="min-w-0">
                  {person.href ? (
                    <Link href={person.href} className="font-bold underline">
                      {person.name || "View Customer"}
                    </Link>
                  ) : (
                    <b>{[person.lead?.first_name, person.lead?.last_name].filter(Boolean).join(" ") || "No name given"}</b>
                  )}
                  <p className="break-words text-[13px] text-[#6b705c]">
                    {[when(person.since), contact && person.lead?.phone, contact && person.lead?.email].filter(Boolean).join(", ")}
                  </p>
                </div>
                <span className="ml-auto flex items-center gap-2.5">
                  {person.lead?.status && <Badge>{person.lead.status.charAt(0).toUpperCase() + person.lead.status.slice(1)}</Badge>}
                  {person.revenue !== null && <b>{formatCurrency(person.revenue)}</b>}
                </span>
              </div>
            ))}
            {people.length === 0 && (
              <p className="border-t border-[#eee9dc] py-3 text-sm text-[#6b705c]">
                {campaign.capture_leads ? "Nobody has left their info from this one yet." : "This one doesn't ask for their name and phone."}
              </p>
            )}
          </Box>

          <Box title="Taps">
            {phones.slice(0, FIRST).map(tap)}
            {phones.length === 0 && <p className="border-t border-[#eee9dc] py-3 text-sm text-[#6b705c]">No taps from a phone yet.</p>}
            {phones.length > FIRST && <More label={`${formatNumber(phones.length - FIRST)} earlier`}>{phones.slice(FIRST).map(tap)}</More>}
            {computers.length > 0 && (
              <More label={`${formatNumber(computers.length)} more from computers, nearly all bots`}>{computers.map(tap)}</More>
            )}
          </Box>
        </CampaignView>
      </div>
    </main>
  );
}

function Box({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-white px-4 pb-2 pt-4 shadow sm:px-5">
      <h2 className="mb-2 text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}

function More({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="group border-t border-[#eee9dc]">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-2.5 text-[13px] font-semibold text-[#6b705c] [&::-webkit-details-marker]:hidden">
        {label}
        <Chevron className="group-open:rotate-180" />
      </summary>
      {children}
    </details>
  );
}
