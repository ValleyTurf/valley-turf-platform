// Jobs: one line per job with its visits (Ryan, 2027-01-01). Replaces the
// separate Jobs, Recurring Services and Visits pages. New jobs with no date
// yet are always at the top, then schedule gaps.
import type { CSSProperties } from "react";
import { Chevron } from "@/app/components/Cards";
import ChoiceMenu from "@/app/components/ChoiceMenu";
import { ArrowLeftIcon, PlusIcon, SearchIcon } from "@/app/components/icons";
import Link from "@/app/components/Link";
import { Badge, PageHeader, PageShell, buttonClass } from "@/app/components/ui";
import { getCurrentUser } from "@/lib/currentUser";
import { formatCurrency, formatCurrencyPrecise, formatNumber } from "@/lib/format";
import { loadContacts } from "@/lib/jobList";
import { JOB_DATES, JOB_KINDS, jobMoney, visitTime, type JobLine, type JobSort, type JobState } from "@/lib/jobListLogic";
import { JOB_STATUSES, loadJobView, type JobParams } from "@/lib/jobListView";
import { isPathAllowedForRole } from "@/lib/permissionRules";
import { getRolePermissions } from "@/lib/permissions";
import { shortDay } from "@/lib/shortDay";
import { acknowledgeScheduleGap } from "./gapActions";

const PER_PAGE = 50;
const DATES_ON_LINE = 3;
const VISITS_INSIDE = 12;
const STATE: Record<JobState, { label: string; tone: "warn" | "bad" | "good" | "neutral" }> = {
  unscheduled: { label: "Not scheduled", tone: "bad" },
  gap: { label: "Schedule gap", tone: "warn" },
  late: { label: "Not marked done", tone: "warn" },
  upcoming: { label: "Upcoming", tone: "good" },
  completed: { label: "Completed", tone: "neutral" },
  archived: { label: "Archived", tone: "neutral" },
};
const CHIP = "inline-flex items-center rounded-full border px-3 py-1.5 text-xs font-bold transition";
const ON = "border-[#174734] bg-[#174734] text-white";
const OFF = "border-[#d8d3c6] bg-white hover:border-[#174734]";

const count = (many: number, word: string) => `${formatNumber(many)} ${word}${many === 1 ? "" : "s"}`;
const dashed = <span className="text-[#b9b4a4]">-</span>;

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="min-w-0 rounded-2xl border border-[#ece8dc] bg-white px-2 py-3 text-center shadow-sm">
      <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#9c7a20]">{label}</p>
      <p className="my-0.5 text-xl font-bold sm:text-2xl">{value}</p>
      <p className="text-xs text-[#6b705c]">{note}</p>
    </div>
  );
}

export default async function JobsPage({ base, params }: { base: "/jobs" | "/recurring-services"; params: JobParams }) {
  const [user, permissions, view] = await Promise.all([getCurrentUser(), getRolePermissions(), loadJobView(params)]);
  const allowed = (href: string) => Boolean(user && isPathAllowedForRole(href, user.role, permissions));
  const { lines, today, dates } = view;
  const everyJob = dates === "all";

  const pages = Math.max(1, Math.ceil(lines.length / PER_PAGE));
  const page = Math.min(Math.max(1, Math.trunc(Number(params.page)) || 1), pages);
  const shown = lines.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const contacts = await loadContacts(shown.flatMap((line) => line.clientId ?? []));

  const current: Record<string, string> = {
    ...(view.search && { q: view.search }),
    ...(view.kind && { kind: view.kind }),
    ...(view.status !== "all" && { status: view.status }),
    ...(view.datesPicked && { timeframe: dates }),
    ...(dates === "custom" && { start: view.startDate, end: view.endDate }),
    ...(view.sort && { sort: view.sort, dir: view.dir }),
  };
  const href = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(current);
    for (const [name, value] of Object.entries(changes)) {
      if (value === null) next.delete(name);
      else next.set(name, value);
    }
    return next.size ? `${base}?${next}` : base;
  };
  const heading = (key: JobSort, label: string) => (
    <Link href={href({ sort: key, dir: view.sort === key && view.dir === "asc" ? "desc" : "asc" })} className="hover:text-[#174734]">
      {label}
      {view.sort === key && (view.dir === "asc" ? " \u2191" : " \u2193")}
    </Link>
  );

  const recurring = lines.filter((line) => line.kind !== "One-Time");
  const oneTime = lines.filter((line) => line.kind === "One-Time");
  const money = (list: JobLine[]) => list.reduce((total, line) => total + jobMoney(line), 0);
  const withVisits = (list: JobLine[]) => list.filter((line) => line.visits.length > 0).length;
  const period = JOB_DATES.find((option) => option.value === dates)?.label ?? "";
  const customers = new Set(lines.filter((line) => line.visits.length > 0).map((line) => line.clientId ?? line.name)).size;
  const waiting = lines.filter((line) => line.state === "unscheduled").length;
  const gaps = lines.filter((line) => line.state === "gap").length;

  const columns = { "--cols": "minmax(0,1.25fr) minmax(0,1.8fr) minmax(0,.9fr) minmax(0,1.3fr) 90px 130px 16px" } as CSSProperties;
  const ROW = "grid grid-cols-[minmax(0,1fr)_auto_16px] items-center gap-x-2.5 px-4 tabular-nums lg:[grid-template-columns:var(--cols)]";
  const WIDE = "hidden lg:block";

  // For every job: the next visit, or the last one. Otherwise the dates in
  // the period.
  const daysOf = (line: JobLine) => {
    if (everyJob) {
      const next = line.visits.find((visit) => visit.day >= today);
      const last = line.visits.at(-1);
      return next ? `Next ${shortDay(next.day, today)}` : last ? `Last ${shortDay(last.day, today)}` : "";
    }
    const days = line.visits.map((visit) => shortDay(visit.day, today));
    return days.length > DATES_ON_LINE ? `${days.slice(0, DATES_ON_LINE).join(", ")} +${days.length - DATES_ON_LINE} more` : days.join(", ");
  };
  // Inside a line: the visits nearest today when there are too many.
  const visitsIn = (line: JobLine) => {
    if (line.visits.length <= VISITS_INSIDE) return line.visits;
    const ahead = line.visits.findIndex((visit) => visit.day >= today);
    const start = Math.min(Math.max(0, (ahead === -1 ? line.visits.length : ahead) - VISITS_INSIDE / 2), line.visits.length - VISITS_INSIDE);
    return line.visits.slice(start, start + VISITS_INSIDE);
  };

  return (
    <PageShell>
      <PageHeader
        kicker="Jobs"
        title="Jobs"
        actions={
          <>
            {allowed("/jobs/new") && (
              <Link href="/jobs/new" className={buttonClass("primary")}>
                <PlusIcon size={16} /> Create Job
              </Link>
            )}
            {allowed("/visits") && (
              <a href={`/api/visits/export?${new URLSearchParams(current)}`} className={buttonClass("secondary")}>
                Export CSV
              </a>
            )}
          </>
        }
      />

      <section className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        {everyJob ? (
          <>
            <Tile label="Jobs" value={formatNumber(lines.length)} note={view.search ? "Found" : "On the books"} />
            <Tile label="Recurring" value={formatNumber(recurring.length)} note="Jobs" />
            <Tile label="One-Time" value={formatNumber(oneTime.length)} note="Jobs" />
            <Tile label="Need a Date" value={formatNumber(waiting + gaps)} note={`${waiting} not scheduled, ${count(gaps, "gap")}`} />
          </>
        ) : (
          <>
            <Tile
              label="Visits"
              value={formatNumber(lines.reduce((total, line) => total + line.visits.length, 0))}
              note={count(customers, "customer")}
            />
            <Tile label="Recurring" value={formatCurrency(money(recurring))} note={count(withVisits(recurring), "job")} />
            <Tile label="One-Time" value={formatCurrency(money(oneTime))} note={count(withVisits(oneTime), "job")} />
            <Tile
              label="Total"
              value={formatCurrency(money(lines))}
              note={dates === "custom" ? `${shortDay(view.startDate, today)} to ${shortDay(view.endDate, today)}` : period}
            />
          </>
        )}
      </section>

      <section className="rounded-2xl border border-[#ece8dc] bg-white shadow-sm" style={columns}>
        <div className="flex flex-wrap items-center gap-2 p-3.5">
          <form action={base} className="relative min-w-[240px] flex-1">
            <SearchIcon size={16} className="pointer-events-none absolute left-3 top-3 text-[#8b8d82]" />
            <input
              type="search"
              name="q"
              defaultValue={view.search}
              placeholder="Search customer, job or job #..."
              aria-label="Search customer, job or job number"
              className="w-full rounded-xl border border-[#d9d4c6] bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
            />
          </form>
          {[null, ...JOB_KINDS].map((kind) => (
            <Link key={kind ?? "all"} href={href({ kind })} scroll={false} className={`${CHIP} ${kind === view.kind ? ON : OFF}`}>
              {kind ?? "All"}
            </Link>
          ))}
          <ChoiceMenu
            label="Dates"
            value={dates}
            on={dates !== "next-30-days"}
            options={JOB_DATES.map((option) => ({
              ...option,
              // Custom starts from the dates on screen.
              href: href({
                timeframe: option.value,
                start: option.value === "custom" ? view.startDate : null,
                end: option.value === "custom" ? view.endDate : null,
              }),
            }))}
          />
          <ChoiceMenu
            label="Status"
            value={view.status}
            on={view.status !== "all"}
            options={JOB_STATUSES.map(({ value, label }) => ({ value, label, href: href({ status: value === "all" ? null : value }) }))}
          />
        </div>

        {dates === "custom" && (
          <form action={base} className="flex flex-wrap items-center gap-2 px-3.5 pb-3.5 text-sm">
            {Object.entries(current).map(
              ([name, value]) => name !== "start" && name !== "end" && <input key={name} type="hidden" name={name} value={value} />,
            )}
            <input
              type="date"
              name="start"
              defaultValue={view.startDate}
              aria-label="From"
              className="rounded-xl border border-[#d9d4c6] px-3 py-2"
            />
            to
            <input type="date" name="end" defaultValue={view.endDate} aria-label="To" className="rounded-xl border border-[#d9d4c6] px-3 py-2" />
            <button type="submit" className={buttonClass("primary")}>
              Show
            </button>
          </form>
        )}

        <div
          className={`${ROW} hidden border-t border-[#eee9dc] bg-[#f7f6f1] py-2 text-[11px] font-bold uppercase tracking-[0.05em] text-[#6b705c] lg:grid`}
        >
          <span>{heading("name", "Customer")}</span>
          <span>Job</span>
          <span>How Often</span>
          <span>{heading("date", "Visits")}</span>
          <span className="text-right">{heading("price", "Price")}</span>
          <span className="text-right">Status</span>
          <span />
        </div>

        {shown.length === 0 && <p className="border-t border-[#eee9dc] p-6 text-center text-sm text-[#6b705c]">Nothing matches.</p>}
        {shown.map((line) => {
          const pill = <Badge tone={STATE[line.state].tone}>{STATE[line.state].label}</Badge>;
          const contact = line.clientId ? contacts.get(line.clientId) : undefined;
          const manage = `/jobs/${encodeURIComponent(line.id)}/edit`;
          const inside = visitsIn(line);
          const job = [line.number && `Job ${line.number}`, line.work].filter(Boolean).join(", ");

          return (
            <details key={line.id} className="group border-t border-[#eee9dc]">
              <summary className={`${ROW} cursor-pointer list-none py-2.5 text-sm hover:bg-[#fbfaf6] [&::-webkit-details-marker]:hidden`}>
                <span className="min-w-0">
                  <b className="block truncate">{line.name}</b>
                  {/* Phone: the columns that don't fit. */}
                  <span className="block text-xs text-[#6b705c] lg:hidden">
                    {[job, line.howOften.toLowerCase(), daysOf(line)].filter(Boolean).join(", ")}
                  </span>
                </span>
                <span className={`${WIDE} truncate text-[13px] text-[#6b705c]`}>{job || dashed}</span>
                <span className={`${WIDE} truncate`}>{line.howOften}</span>
                <span className={`${WIDE} truncate`}>{daysOf(line) || (line.state === "unscheduled" ? "No date yet" : dashed)}</span>
                <span className="text-right">
                  <b>{line.price === null ? dashed : formatCurrencyPrecise(line.price)}</b>
                  {line.state !== "upcoming" && line.state !== "completed" && <span className="block lg:hidden">{pill}</span>}
                </span>
                <span className={`${WIDE} text-right`}>{pill}</span>
                <Chevron className="group-open:rotate-180" />
              </summary>

              <div className="grid gap-x-8 gap-y-3 border-t border-[#eee9dc] bg-[#f7f6f1] px-4 py-3 text-[13px] lg:grid-cols-[3fr_2fr]">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-[#9c7a20]">Visits</h3>
                  {line.gap && (
                    <div className="flex items-center justify-between gap-3 border-b border-[#e9e4d6] py-1.5">
                      <span>{line.gap.text.replace(/\d{4}-\d{2}-\d{2}/g, (day) => shortDay(day, today))}</span>
                      <form action={acknowledgeScheduleGap}>
                        <input type="hidden" name="key" value={line.gap.key} />
                        <input type="hidden" name="label" value={line.gap.label} />
                        <button type="submit" className={buttonClass("secondary", "sm")}>
                          This Is Intended
                        </button>
                      </form>
                    </div>
                  )}
                  {line.visits.length === 0 && !line.gap && (
                    <p className="py-1.5 text-[#6b705c]">{line.state === "unscheduled" ? "No date yet." : "None in these dates."}</p>
                  )}
                  {inside.map((visit) => (
                    <p key={visit.id} className="flex items-center gap-3 border-b border-[#e9e4d6] py-1.5 last:border-0">
                      <Link
                        href={`/schedule?view=day&date=${visit.day}`}
                        className="w-24 shrink-0 font-bold underline decoration-[#cfc9b8] underline-offset-2 hover:decoration-[#174734]"
                      >
                        {shortDay(visit.day, today)}
                      </Link>
                      <span className="min-w-0 truncate" title={visit.title ?? undefined}>
                        {visitTime(visit) ?? "Any time"}
                      </span>
                      <span className="ml-auto">
                        <Badge tone={STATE[visit.state].tone}>{STATE[visit.state].label}</Badge>
                      </span>
                    </p>
                  ))}
                  {inside.length < line.visits.length && (
                    <p className="pt-1.5 text-[#6b705c]">
                      Showing the {inside.length} closest to today, out of {line.visits.length}.
                    </p>
                  )}
                </div>
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-[#9c7a20]">Job</h3>
                  {[
                    [
                      "Phone",
                      contact?.phone ? (
                        <a key="p" href={`tel:${contact.phone}`} className="hover:underline">
                          {contact.phone}
                        </a>
                      ) : null,
                    ],
                    [
                      "Email",
                      contact?.email ? (
                        <a key="e" href={`mailto:${contact.email}`} className="break-all hover:underline">
                          {contact.email}
                        </a>
                      ) : null,
                    ],
                    ["Runs until", line.kind === "One-Time" ? null : line.runsUntil ? shortDay(line.runsUntil, today) : "Ongoing"],
                  ].map(
                    ([label, value]) =>
                      value && (
                        <p key={String(label)} className="flex justify-between gap-3 border-b border-[#e9e4d6] py-1.5">
                          <span className="text-[#6b705c]">{label}</span>
                          <span className="min-w-0 text-right">{value}</span>
                        </p>
                      ),
                  )}
                  <p className="mt-2 flex flex-wrap gap-2">
                    {allowed(manage) && (
                      <Link href={manage} className={buttonClass(line.state === "unscheduled" ? "primary" : "secondary", "sm")}>
                        {line.state === "unscheduled" ? "Pick a Date" : "Manage Job"}
                      </Link>
                    )}
                    {line.clientId && (
                      <Link href={`/customers/${encodeURIComponent(line.clientId)}`} className={buttonClass("secondary", "sm")}>
                        Open Customer
                      </Link>
                    )}
                  </p>
                </div>
              </div>
            </details>
          );
        })}

        {pages > 1 && (
          <nav className="flex items-center justify-between gap-3 border-t border-[#eee9dc] px-4 py-3 text-sm font-semibold text-[#6b705c]">
            {page > 1 ? (
              <Link href={href({ page: String(page - 1) })} className={buttonClass("secondary", "sm")}>
                <ArrowLeftIcon size={16} /> Previous
              </Link>
            ) : (
              <span />
            )}
            Page {page} of {pages}
            {page < pages ? (
              <Link href={href({ page: String(page + 1) })} className={buttonClass("secondary", "sm")}>
                Next <ArrowLeftIcon size={16} className="rotate-180" />
              </Link>
            ) : (
              <span />
            )}
          </nav>
        )}
      </section>
    </PageShell>
  );
}
