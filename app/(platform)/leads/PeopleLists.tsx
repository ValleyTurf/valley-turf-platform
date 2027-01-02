"use client";

// The lists on Leads & Quotes: Active, then a closed section for everyone
// who is finished. Search looks through all of them.
import { useMemo, useState, useTransition, type CSSProperties, type ReactNode } from "react";
import BusinessCallButton from "@/app/components/BusinessCallButton";
import { useAccess } from "@/app/components/AccessProvider";
import { Chevron } from "@/app/components/Cards";
import ConfirmSubmitButton from "@/app/components/ConfirmSubmitButton";
import { SearchIcon } from "@/app/components/icons";
import Link from "@/app/components/Link";
import { Badge, buttonClass } from "@/app/components/ui";
import { formatCurrency } from "@/lib/format";
import type { Person } from "@/lib/leadsAndQuotes";
import { CLOSED_SECTIONS, type PersonState, type SectionKey } from "@/lib/leadsAndQuotesLogic";
import { deleteDraftQuote, retryQuoteJobConversion } from "../quotes/actions";
import { createCustomerForLead, deleteLead, setLeadStatus } from "./actions";
import { addDraftAsLead, dismissDraft } from "./draftActions";

type Can = Record<"leads" | "quotes" | "customers" | "jobs" | "messages" | "campaigns" | "edit" | "prices", boolean>;

const AT_A_TIME = 25;
// Gold is waiting on you, blue is waiting on them.
const pillColor = (person: Person) =>
  person.needsYou
    ? "bg-[#fdf3d3] text-[#8a6a14]"
    : person.state === "sent"
      ? "bg-blue-100 text-blue-800"
      : person.section === "accepted"
        ? "bg-green-100 text-green-800"
        : "bg-[#eeece4] text-[#6b705c]";
const COLUMNS = { "--cols": "minmax(0,1.2fr) minmax(0,1fr) minmax(0,.8fr) minmax(0,1.7fr) minmax(0,.7fr) minmax(0,1.5fr) 16px" } as CSSProperties;
const ROW = "grid grid-cols-[minmax(0,1fr)_auto_16px] items-center gap-x-2.5 px-4 tabular-nums lg:[grid-template-columns:var(--cols)]";
const WIDE = "hidden lg:block";
const BOX = "overflow-hidden rounded-2xl border border-[#ece8dc] bg-white shadow-sm";
const LABEL = "text-xs font-bold uppercase tracking-[0.08em] text-[#9c7a20]";
const LINK = "underline decoration-[#cfc9b8] underline-offset-2 hover:decoration-[#174734]";

const digitsOf = (text: string) => text.replace(/\D/g, "");

function searchable(person: Person): string {
  const numbers = [person.quote?.number, ...person.otherQuotes.map((quote) => digitsOf(quote.label))].filter(Boolean);
  return [
    person.name,
    person.phone,
    person.email,
    person.address,
    person.city,
    person.status,
    person.source,
    person.campaign?.name,
    person.quote?.service,
    ...numbers.map((number) => `quote ${number} #${number}`),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <p className="flex justify-between gap-3 py-1">
      <span className="shrink-0 text-[#6b705c]">{label}</span>
      <span className="min-w-0 break-words text-right">{children}</span>
    </p>
  );
}

function Headings() {
  return (
    <div
      className={`${ROW} hidden border-t border-[#eee9dc] bg-[#f7f6f1] py-2 text-[11px] font-bold uppercase tracking-[0.06em] text-[#6b705c] lg:grid`}
    >
      <span>Name</span>
      <span>City</span>
      <span>Came In</span>
      <span>Quote</span>
      {useAccess().can("show_prices") ? <span className="text-right">Price</span> : <span />}
      <span className="text-right">Status</span>
      <span />
    </div>
  );
}

// Only the buttons that make sense for where this person stands. The first
// one is the green one.
function Actions({ person, can }: { person: Person; can: Can }) {
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const { state, leadId, formId, clientId, quote } = person;
  const plain = buttonClass("secondary", "sm");

  const run = (action: () => Promise<{ error: string | null }>) =>
    startTransition(async () => {
      setError((await action()).error);
    });
  const submit = (label: string, action: () => Promise<void>, look = plain) => (
    <form key={label} action={action}>
      <button type="submit" className={look}>
        {label}
      </button>
    </form>
  );
  const link = (label: string, href: string, look = plain) => (
    <Link key={label} href={href} className={look}>
      {label}
    </Link>
  );
  const main = buttonClass("primary", "sm");

  const openQuote = (look = plain) => can.quotes && quote && link("Open Quote", `/quotes/${quote.id}`, look);
  const writeQuote = (label: string, look = plain) => can.edit && leadId && link(label, `/quotes/new?leadId=${encodeURIComponent(leadId)}`, look);
  const openCustomer = can.customers && clientId && link("Open Customer", `/customers/${encodeURIComponent(clientId)}`);
  const call = person.phone && digitsOf(person.phone).length >= 10 && (
    <BusinessCallButton key="call" phone={person.phone} className={plain}>
      Call
    </BusinessCallButton>
  );
  const text = can.messages && clientId && person.phone && person.textsOk && link("Text", `/messages/${encodeURIComponent(clientId)}`);
  const mark = (label: string, status: string) => can.leads && leadId && submit(label, setLeadStatus.bind(null, leadId, status));
  const addCustomer = can.leads && leadId && !clientId && submit("Add as Customer", createCustomerForLead.bind(null, leadId));
  const removeLead = can.leads && leadId && (
    <form key="delete" action={deleteLead.bind(null, leadId)}>
      <ConfirmSubmitButton confirmMessage={`Delete the lead for ${person.name}? This can't be undone.`} className={`${plain} !text-red-700`}>
        Delete
      </ConfirmSubmitButton>
    </form>
  );

  const buttons: Record<PersonState, ReactNode[]> = {
    new: [
      writeQuote("Create Quote", main),
      call,
      text,
      person.contacted ? mark("Reset to New", "new") : mark("Mark Contacted", "contacted"),
      mark("Can't Quote", "needs_info"),
      mark("Mark Lost", "lost"),
    ],
    form: formId
      ? [
          <button key="add" type="button" disabled={busy} onClick={() => run(() => addDraftAsLead(formId))} className={main}>
            Add as Lead
          </button>,
          call,
          person.email && (
            <a key="email" href={`mailto:${person.email}`} className={plain}>
              Email
            </a>
          ),
          <button key="dismiss" type="button" disabled={busy} onClick={() => run(() => dismissDraft(formId))} className={plain}>
            Dismiss
          </button>,
        ]
      : [],
    draft: [
      openQuote(main),
      can.edit && quote && (
        <form key="delete" action={deleteDraftQuote.bind(null, quote.id)}>
          <ConfirmSubmitButton
            confirmMessage={`Delete the draft quote for ${person.name}? This can't be undone.`}
            className={`${plain} !text-red-700`}
          >
            Delete
          </ConfirmSubmitButton>
        </form>
      ),
    ],
    // Renewing and sending are both on the quote's own page.
    still: [can.edit && quote && link("Renew Quote", `/quotes/${quote.id}`, main), call, text],
    stuck: [can.edit && quote && submit("Make the Job", retryQuoteJobConversion.bind(null, quote.id), main), openQuote(), call],
    sent: [openQuote(main), call, text, mark("Mark Lost", "lost")],
    accepted: [can.jobs && person.jobId && link("Open Job", `/jobs/${encodeURIComponent(person.jobId)}/edit`, main), openCustomer, openQuote()],
    expired: [writeQuote("Create New Quote", main), openQuote(leadId ? plain : main), call, text],
    declined: [openQuote(main), writeQuote("Create New Quote")],
    lost: [mark("Reset to New", "new"), openQuote(), removeLead],
    cant: [writeQuote("Create Quote", main), openQuote(), call, text, mark("Reset to New", "new"), mark("Mark Lost", "lost")],
  };

  return (
    <div>
      <div className="flex flex-wrap content-start gap-2">
        {buttons[state]}
        {addCustomer}
      </div>
      {error && <p className="mt-2 font-semibold text-red-700">{error}</p>}
    </div>
  );
}

function Inside({ person, can }: { person: Person; can: Can }) {
  return (
    <div className="grid gap-x-7 gap-y-3.5 border-t border-[#eee9dc] bg-[#f7f6f1] px-4 py-3 text-[13px] lg:grid-cols-[1.1fr_1.1fr_.9fr]">
      <div>
        <h3 className={LABEL}>Contact</h3>
        <Detail label="Phone">{person.phone ?? "-"}</Detail>
        <Detail label="Email">
          {person.email ? (
            <a href={`mailto:${person.email}`} className="break-all hover:underline">
              {person.email}
            </a>
          ) : (
            "-"
          )}
        </Detail>
        <Detail label="Address">
          {person.address ?? "-"}
          {person.addressCheck && (
            <span className="ml-1.5">
              <Badge tone={person.addressCheck === "Verified" ? "good" : person.addressCheck === "Needs Fix" ? "bad" : "warn"}>
                {person.addressCheck}
              </Badge>
            </span>
          )}
        </Detail>
        {person.leadId && <Detail label="OK to text">{person.textsOk ? "Yes" : "No"}</Detail>}
      </div>

      <div>
        <h3 className={LABEL}>Details</h3>
        <Detail label="Came from">
          {person.source}
          {person.campaign && (
            <>
              {", "}
              {can.campaigns ? (
                <Link href={`/campaigns/${person.campaign.slug}`} className={LINK}>
                  {person.campaign.name}
                </Link>
              ) : (
                person.campaign.name
              )}
            </>
          )}
        </Detail>
        {person.heard && <Detail label="Heard about us">{person.heard}</Detail>}
        {person.siteFrom && <Detail label="Found the site from">{person.siteFrom}</Detail>}
        {(person.turfSize || person.leadId) && (
          <Detail label="Turf size">
            {person.turfSize ? `${person.turfSize}${/\d/.test(person.turfSize) ? " sq ft" : ""}` : "Not given"}
            {person.leadId && (
              <>
                {", "}
                <Link href={`/measure?leadId=${encodeURIComponent(person.leadId)}`} className={LINK}>
                  measure it
                </Link>
              </>
            )}
          </Detail>
        )}
        {person.dates.map(([label, value]) => (
          <Detail key={label} label={label}>
            {value}
          </Detail>
        ))}
        {person.otherQuotes.length > 0 && (
          <Detail label={person.otherQuotes.length === 1 ? "Other quote" : "Other quotes"}>
            {person.otherQuotes.map((quote) => (
              <Link key={quote.id} href={`/quotes/${quote.id}`} className={`block ${LINK}`}>
                {quote.label}
              </Link>
            ))}
          </Detail>
        )}
        {person.earlierRequests.length > 0 && (
          <Detail label="Also asked">
            {person.earlierRequests.map((request) => (
              <Link key={request.id} href={`/leads/${request.id}`} className={`block ${LINK}`}>
                {request.label}
              </Link>
            ))}
          </Detail>
        )}
      </div>

      <Actions person={person} can={can} />

      {(person.why || person.notes || person.photos.length > 0) && (
        <div className="space-y-2 border-t border-[#e9e4d6] pt-3 lg:col-span-3">
          {person.why && (
            <p>
              <span className="text-[#6b705c]">{person.state === "stuck" ? "What went wrong:" : "Why:"}</span> {person.why}
            </p>
          )}
          {person.notes && (
            <p className="whitespace-pre-wrap">
              <span className="text-[#6b705c]">Notes:</span> {person.notes}
            </p>
          )}
          {person.photos.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {person.photos.map((url) => (
                <a key={url} href={url} target="_blank" rel="noopener noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a customer's photo in storage, not a site image */}
                  <img src={url} alt="Sent with the request" className="h-24 w-32 rounded-lg border border-[#e7e2d5] object-cover" />
                </a>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Line({ person, can }: { person: Person; can: Can }) {
  // Nothing inside is drawn (and no photo loads) until it's opened.
  const [opened, setOpened] = useState(false);
  const quote = person.quote && `Quote ${person.quote.number}, ${person.quote.service}`;
  const pill = <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${pillColor(person)}`}>{person.status}</span>;
  const price = !can.prices ? null : person.price !== null ? formatCurrency(person.price) : person.quote ? "3 options" : "-";

  return (
    <details className="group border-t border-[#eee9dc]" onToggle={(event) => event.currentTarget.open && setOpened(true)}>
      <summary className={`${ROW} cursor-pointer list-none py-2.5 text-sm hover:bg-[#fbfaf6] [&::-webkit-details-marker]:hidden`}>
        <span className="min-w-0">
          <b className="block truncate">{person.name}</b>
          {/* Phone: the columns that don't fit. */}
          <span className="block text-xs text-[#6b705c] lg:hidden">{[person.city, person.cameInLabel, quote].filter(Boolean).join(", ")}</span>
        </span>
        <span className={`${WIDE} truncate`}>{person.city ?? "-"}</span>
        <span className={`${WIDE} truncate`}>{person.cameInLabel}</span>
        <span className={`${WIDE} truncate text-[13px] text-[#6b705c]`}>{quote ?? "None yet"}</span>
        <span className="text-right">
          <b>{price}</b>
          <span className="block lg:hidden">{pill}</span>
        </span>
        <span className={`${WIDE} text-right`}>{pill}</span>
        <Chevron className="group-open:rotate-180" />
      </summary>
      {opened && <Inside person={person} can={can} />}
    </details>
  );
}

function ClosedSection({
  label,
  people,
  startOpen,
  searching,
  can,
}: {
  label: string;
  people: Person[];
  startOpen: boolean;
  searching: boolean;
  can: Can;
}) {
  const [open, setOpen] = useState(startOpen);
  const [limit, setLimit] = useState(AT_A_TIME);
  const showing = open || searching;
  const total = people.reduce((sum, person) => sum + (person.price ?? 0), 0);

  return (
    <section className={BOX}>
      <button type="button" aria-expanded={showing} onClick={() => setOpen(!open)} className="flex w-full items-center gap-2.5 px-4 py-3.5 text-left">
        <b className="text-base">{label}</b>
        <span className="text-[13px] text-[#6b705c]">
          {people.length}
          {total > 0 && `, ${formatCurrency(total)}`}
        </span>
        <Chevron className={`ml-auto ${showing ? "rotate-180" : ""}`} />
      </button>
      {showing && (
        <>
          <Headings />
          {people.length === 0 && <p className="border-t border-[#eee9dc] p-5 text-center text-sm text-[#6b705c]">Nobody here.</p>}
          {people.slice(0, limit).map((person) => (
            <Line key={person.key} person={person} can={can} />
          ))}
          {people.length > limit && (
            <button
              type="button"
              onClick={() => setLimit(limit + AT_A_TIME)}
              className="w-full border-t border-[#eee9dc] px-4 py-2.5 text-center text-sm font-bold hover:bg-[#fbfaf6]"
            >
              Show More ({people.length - limit} left)
            </button>
          )}
        </>
      )}
    </section>
  );
}

export default function PeopleLists({
  people,
  startSearch,
  startOpen,
  can,
}: {
  people: Person[];
  startSearch: string;
  startOpen: SectionKey | null;
  can: Can;
}) {
  const [search, setSearch] = useState(startSearch);
  const needle = search.trim().toLowerCase();

  const withText = useMemo(() => people.map((person) => ({ person, text: searchable(person), phone: digitsOf(person.phone ?? "") })), [people]);
  const digits = digitsOf(needle);
  const phoneSearch = digits.length >= 4 && !/[a-z]/.test(needle);
  const found = needle
    ? withText.filter(({ text, phone }) => text.includes(needle) || (phoneSearch && phone.includes(digits))).map(({ person }) => person)
    : people;
  const active = found.filter((person) => person.section === "active");

  return (
    <div className="space-y-3" style={COLUMNS}>
      <div className={`${BOX} relative p-3.5`}>
        <SearchIcon size={16} className="pointer-events-none absolute left-6.5 top-6.5 text-[#8b8d82]" />
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search everyone by name, phone, address or quote #..."
          aria-label="Search everyone by name, phone, address or quote number"
          className="w-full rounded-xl border border-[#d9d4c6] bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
        />
      </div>

      <section className={BOX}>
        <div className="flex items-baseline gap-2.5 px-4 py-3.5">
          <h2 className="text-[17px] font-bold">Active</h2>
          <span className="text-[13px] text-[#6b705c]">
            {active.length} {active.length === 1 ? "person" : "people"}
          </span>
        </div>
        <Headings />
        {active.map((person) => (
          <Line key={person.key} person={person} can={can} />
        ))}
        {active.length === 0 && (
          <p className="border-t border-[#eee9dc] p-5 text-center text-sm text-[#6b705c]">
            {needle ? "Nobody active matches." : "Nobody is waiting right now."}
          </p>
        )}
      </section>

      {CLOSED_SECTIONS.map(({ key, label }) => {
        const theirs = found.filter((person) => person.section === key);
        if (needle && theirs.length === 0) return null;
        return <ClosedSection key={key} label={label} people={theirs} startOpen={startOpen === key} searching={Boolean(needle)} can={can} />;
      })}
    </div>
  );
}
