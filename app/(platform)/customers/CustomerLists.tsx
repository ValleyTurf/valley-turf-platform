"use client";

// The sections on Customers: people on a plan, then a closed section for
// everyone else. Search looks through all of them as you type.
import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { useAccess } from "@/app/components/AccessProvider";
import { Chevron } from "@/app/components/Cards";
import { SearchIcon } from "@/app/components/icons";
import Link from "@/app/components/Link";
import { Badge, buttonClass } from "@/app/components/ui";
import type { CustomerLine } from "@/lib/customerList";
import { tagClass } from "@/lib/customerTagsLogic";
import { churnReasonLabel } from "@/lib/deactivation";
import { formatCurrency } from "@/lib/format";
import { PLANS, PLAN_NAMES } from "@/lib/planNames";
import { monthlyValue, planPrice } from "@/lib/recurringRevenueLogic";
import { shortDay } from "@/lib/shortDay";

type Section = CustomerLine["stage"];
type SortKey = "name" | "city" | "plan" | "next" | "last" | "added" | "revenue" | "price";
type Sort = { key: SortKey; down: boolean };

const SECTIONS: { key: Section; title: string; sort: Sort }[] = [
  { key: "plan", title: "On a Plan", sort: { key: "name", down: false } },
  { key: "recent", title: "Cleaned in the Last Year or Booked, No Plan", sort: { key: "last", down: true } },
  { key: "past", title: "Over a Year Ago", sort: { key: "last", down: true } },
  { key: "never", title: "Never Had a Cleaning", sort: { key: "added", down: true } },
  { key: "canceled", title: "Permanently Canceled", sort: { key: "name", down: false } },
];
const AT_A_TIME = 20;
// Name, city, phone, plan, plan price, next visit, last visit, revenue.
const columns = (shows: { phone: boolean; price: boolean; revenue: boolean }) =>
  ({
    "--cols": `minmax(0,1.5fr) minmax(0,1fr) ${shows.phone ? "minmax(0,1.05fr) " : ""}minmax(0,1.1fr) ${shows.price ? "minmax(0,1.3fr) " : ""}minmax(0,.8fr) minmax(0,.95fr)${shows.revenue ? " minmax(0,.7fr)" : ""}`,
  }) as CSSProperties;
const ROW = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 px-4 tabular-nums lg:[grid-template-columns:var(--cols)]";
const WIDE = "hidden lg:block";
const BOX = "overflow-hidden rounded-2xl border border-[#ece8dc] bg-white shadow-sm";
const MENU = "rounded-full border border-[#d8d3c6] bg-white px-3 py-2 text-xs font-bold outline-none focus:border-[#174734]";

const digitsOf = (text: string) => text.replace(/\D/g, "");

const VALUE: Record<SortKey, (line: CustomerLine) => string | number | null> = {
  name: (line) => line.name.toLowerCase(),
  city: (line) => line.city,
  plan: (line) => (line.plans.length ? PLANS.indexOf(line.plans[0].plan) : null),
  next: (line) => line.next,
  last: (line) => line.last,
  added: (line) => line.added,
  revenue: (line) => line.revenue || null,
  // By what it comes to a month, so $500 a month is above $562.50 every 6.
  price: (line) => line.plans.reduce((sum, { plan, price }) => sum + monthlyValue(price, plan), 0) || null,
};

// Blanks go last whichever way it's sorted.
function sorted(lines: CustomerLine[], { key, down }: Sort): CustomerLine[] {
  const value = VALUE[key];
  return [...lines].sort((a, b) => {
    const [x, y] = [value(a), value(b)];
    if (x === null || y === null) return x === y ? a.name.localeCompare(b.name) : x === null ? 1 : -1;
    return (x < y ? -1 : x > y ? 1 : 0) * (down ? -1 : 1) || a.name.localeCompare(b.name);
  });
}

export default function CustomerLists({
  customers,
  today,
  colors,
  startSearch,
  startTag,
  openCanceled,
}: {
  customers: CustomerLine[];
  today: string;
  colors: Record<string, string>;
  startSearch: string;
  startTag: string;
  openCanceled: boolean;
}) {
  const { can } = useAccess();
  const [search, setSearch] = useState(startSearch);
  const [plan, setPlan] = useState("");
  const [tag, setTag] = useState(startTag);

  const tags = useMemo(() => Array.from(new Set(customers.flatMap((line) => line.tags))).sort((a, b) => a.localeCompare(b)), [customers]);
  const withText = useMemo(
    () =>
      customers.map((line) => ({
        line,
        text: [line.name, line.company, line.email, line.phone, line.street, line.city, ...line.tags].filter(Boolean).join(" ").toLowerCase(),
        phone: digitsOf(line.phone ?? ""),
      })),
    [customers],
  );

  const needle = search.trim().toLowerCase();
  const digits = digitsOf(needle);
  const phoneSearch = digits.length >= 3 && /^[\d\s().+-]+$/.test(needle);
  const narrowed = Boolean(needle || plan || tag);
  const shown = useMemo(
    () =>
      withText
        .filter(
          ({ line, text, phone }) =>
            (!needle || text.includes(needle) || (phoneSearch && phone.includes(digits))) &&
            (!plan || line.plans.some((mine) => mine.plan === plan)) &&
            (!tag || line.tags.includes(tag)),
        )
        .map(({ line }) => line),
    [withText, needle, phoneSearch, digits, plan, tag],
  );
  const onPlan = (name: string) => customers.filter((line) => line.stage === "plan" && line.plans.some((mine) => mine.plan === name)).length;

  return (
    <div className="space-y-3">
      <div className={`${BOX} flex flex-wrap items-center gap-2 px-3.5 py-3`}>
        <label className="relative min-w-0 flex-[1_1_240px]">
          <SearchIcon size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#8b8d82]" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label="Search customers"
            placeholder={can("show_contact") ? "Search everyone by name, phone, email, city or street..." : "Search by name, city or street..."}
            className="w-full rounded-xl border border-[#d9d4c6] py-2.5 pl-9 pr-3 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
          />
        </label>
        <select aria-label="Plan" value={plan} onChange={(event) => setPlan(event.target.value)} className={MENU}>
          <option value="">All Plans</option>
          {PLANS.filter((name) => onPlan(name) > 0).map((name) => (
            <option key={name} value={name}>
              {PLAN_NAMES[name]} ({onPlan(name)})
            </option>
          ))}
        </select>
        {(tags.length > 0 || tag) && (
          <select aria-label="Tag" value={tag} onChange={(event) => setTag(event.target.value)} className={MENU}>
            <option value="">All Tags</option>
            {tag && !tags.includes(tag) && <option value={tag}>{tag}</option>}
            {tags.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        )}
      </div>

      {SECTIONS.map((section) => {
        const lines = shown.filter((line) => line.stage === section.key);
        if (lines.length === 0 && (narrowed || section.key !== "plan")) return null;
        return (
          <SectionBox
            // A search opens what it finds; clearing it closes them again.
            key={`${section.key}|${narrowed}`}
            section={section}
            lines={lines}
            open={section.key === "plan" || narrowed || (openCanceled && section.key === "canceled")}
            today={today}
            colors={colors}
          />
        );
      })}
      {narrowed && shown.length === 0 && <p className={`${BOX} px-4 py-6 text-center text-sm text-[#6b705c]`}>Nobody matches.</p>}
    </div>
  );
}

function SectionBox({
  section,
  lines,
  open,
  today,
  colors,
}: {
  section: (typeof SECTIONS)[number];
  lines: CustomerLine[];
  open: boolean;
  today: string;
  colors: Record<string, string>;
}) {
  const { can } = useAccess();
  const shows = { phone: can("show_contact"), price: section.key === "plan" && can("show_prices"), revenue: can("show_billing") };
  const [isOpen, setIsOpen] = useState(open);
  const [sort, setSort] = useState(section.sort);
  const [all, setAll] = useState(false);
  const inOrder = useMemo(() => (isOpen ? sorted(lines, sort) : []), [isOpen, lines, sort]);
  const never = section.key === "never";
  const canceled = section.key === "canceled";

  const heading = (key: SortKey, label: string, right = false) => (
    <button
      type="button"
      // Dates and money start with the newest and the most.
      onClick={() => setSort(sort.key === key ? { key, down: !sort.down } : { key, down: !["name", "city", "plan", "next"].includes(key) })}
      className={`font-bold uppercase tracking-[0.06em] hover:text-[#174734] ${right ? "text-right" : "text-left"}`}
    >
      {label}
      {sort.key === key && (sort.down ? " \u2193" : " \u2191")}
    </button>
  );

  return (
    <section className={BOX} style={columns(shows)}>
      <h2>
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          aria-expanded={isOpen}
          className="flex w-full items-center gap-2.5 px-4 py-3 text-left text-base font-bold hover:bg-[#fbfaf6]"
        >
          {section.title}
          <span className="text-[13px] font-normal text-[#6b705c]">{lines.length.toLocaleString("en-US")}</span>
          <Chevron className={`ml-auto ${isOpen ? "rotate-180" : ""}`} />
        </button>
      </h2>

      {isOpen && (
        <>
          <div className={`${ROW} hidden border-t border-[#eee9dc] bg-[#f7f6f1] py-2 text-[11px] text-[#6b705c] lg:grid`}>
            {heading("name", "Name")}
            {heading("city", "City")}
            {shows.phone && <span className="font-bold uppercase tracking-[0.06em]">Phone</span>}
            {canceled ? <span className="font-bold uppercase tracking-[0.06em]">Why</span> : heading("plan", "Plan")}
            {shows.price && heading("price", "Plan Price")}
            {heading("next", "Next Visit")}
            {never ? heading("added", "Added") : heading("last", "Last Visit")}
            {shows.revenue && heading("revenue", "Revenue", true)}
          </div>
          {(all ? inOrder : inOrder.slice(0, AT_A_TIME)).map((line) => (
            <Line key={line.id} line={line} today={today} colors={colors} shows={shows} />
          ))}
          {lines.length === 0 && <p className="border-t border-[#eee9dc] px-4 py-5 text-sm text-[#6b705c]">Nobody is on a plan yet.</p>}
          {!all && lines.length > AT_A_TIME && (
            <div className="border-t border-[#eee9dc] p-3 text-center">
              <button type="button" onClick={() => setAll(true)} className={buttonClass("secondary", "sm")}>
                Show all {lines.length.toLocaleString("en-US")}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function Line({
  line,
  today,
  colors,
  shows,
}: {
  line: CustomerLine;
  today: string;
  colors: Record<string, string>;
  shows: { phone: boolean; price: boolean; revenue: boolean };
}) {
  const plans = line.plans.map(({ plan, price }) =>
    price > 0 && line.stage === "plan" ? `${PLAN_NAMES[plan]} ${planPrice(price, plan)}` : PLAN_NAMES[plan],
  );
  const never = line.stage === "never";
  const dash: ReactNode = <span className="text-[#b5b2a5]">-</span>;
  const date = never ? line.added : line.last;
  const why = line.why ? churnReasonLabel(line.why) : null;

  return (
    <Link href={`/customers/${encodeURIComponent(line.id)}`} className={`${ROW} border-t border-[#eee9dc] py-2.5 text-sm hover:bg-[#fbfaf6]`}>
      <span className="min-w-0">
        <b className="block truncate">{line.name}</b>
        {(line.company || line.hold || line.tags.length > 0) && (
          <span className="mt-0.5 flex flex-wrap items-center gap-1">
            {line.company && <span className="truncate text-xs text-[#6b705c]">{line.company}</span>}
            {line.hold && <Badge tone="warn">{line.hold}</Badge>}
            {line.tags.map((tag) => (
              <span key={tag} className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${tagClass(tag)}`}>
                {tag}
              </span>
            ))}
          </span>
        )}
        {/* Phone: what doesn't fit beside the name. */}
        <span className="mt-0.5 block truncate text-xs text-[#6b705c] lg:hidden">
          {[
            plans.join(", "),
            line.next
              ? `next ${shortDay(line.next, today)}`
              : never
                ? `added ${shortDay(line.added, today)}`
                : line.last && `last ${shortDay(line.last, today)}`,
            plans.length === 0 && line.city,
          ]
            .filter(Boolean)
            .join(", ")}
        </span>
      </span>
      <span className={`${WIDE} truncate`}>{line.city ?? dash}</span>
      {shows.phone && <span className={`${WIDE} truncate`}>{line.phone ?? dash}</span>}
      <span className={`${WIDE} min-w-0 truncate`}>
        {line.stage === "canceled"
          ? (why ?? dash)
          : line.plans.length > 0
            ? line.plans.map(({ plan }) => (
                <span key={plan} className={`mr-1 inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${colors[plan]}`}>
                  {PLAN_NAMES[plan]}
                </span>
              ))
            : dash}
      </span>
      {shows.price && (
        <span className={WIDE}>
          {line.plans.map(({ plan, price }) => (
            <span key={plan} className="block truncate">
              {price > 0 ? planPrice(price, plan) : dash}
            </span>
          ))}
        </span>
      )}
      <span className={WIDE}>{line.next ? shortDay(line.next, today) : dash}</span>
      <span className={WIDE}>{date ? shortDay(date, today) : dash}</span>
      {shows.revenue && <b className="text-right">{line.revenue > 0 ? formatCurrency(line.revenue) : dash}</b>}
    </Link>
  );
}
