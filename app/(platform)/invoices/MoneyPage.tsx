// Invoices & Payments: one line per invoice, with how it was paid once it is
// (Ryan, 2027-01-01). Replaces the separate Invoices, Transactions and Stripe
// Payouts pages. Money columns only show to people allowed to see payments.
import { Suspense, type CSSProperties, type ReactNode } from "react";
import { after } from "next/server";
import { ArrowLeftIcon, ChevronDownIcon, PlusIcon, SearchIcon } from "@/app/components/icons";
import ChoiceMenu from "@/app/components/ChoiceMenu";
import Link from "@/app/components/Link";
import { Badge, PageHeader, PageShell, buttonClass } from "@/app/components/ui";
import { getCurrentUser } from "@/lib/currentUser";
import { formatCurrency, formatCurrencyPrecise, formatNumber } from "@/lib/format";
import { loadMoneyList } from "@/lib/moneyList";
import { LIST_SORTS, matchesSearch, sortMoneyLines, type LineState, type ListSort, type MoneyLine } from "@/lib/moneyListLogic";
import { fillBankDays } from "@/lib/paymentBankDays";
import { isPathAllowedForRole } from "@/lib/permissionRules";
import { getRolePermissions } from "@/lib/permissions";
import { phoenixToday } from "@/lib/phoenixDate";
import { shortDay } from "@/lib/shortDay";
import { getTransactionDateRange, isTransactionTimeframe } from "@/lib/transactionFormatting";
import Deposits from "./Deposits";

export type MoneyParams = {
  q?: string;
  show?: string;
  timeframe?: string;
  start?: string;
  end?: string;
  method?: string;
  sort?: string;
  dir?: string;
  page?: string;
  deposit?: string;
};

const PER_PAGE = 50;
const PERIODS = [
  { value: "last-7-days", label: "Last 7 Days" },
  { value: "last-30-days", label: "Last 30 Days" },
  { value: "this-month", label: "This Month" },
  { value: "last-month", label: "Last Month" },
  { value: "last-90-days", label: "Last 90 Days" },
  { value: "ytd", label: "This Year" },
  { value: "all", label: "Everything" },
  { value: "custom", label: "Custom" },
];
const VIEWS: { value: string; label: string; states: LineState[] | null }[] = [
  { value: "all", label: "All", states: null },
  { value: "unpaid", label: "Unpaid", states: ["overdue", "unpaid"] },
  { value: "overdue", label: "Overdue", states: ["overdue"] },
  { value: "paid", label: "Paid", states: ["paid"] },
  { value: "draft", label: "Draft", states: ["draft"] },
];
const TONE = { overdue: "bad", unpaid: "warn", draft: "neutral", paid: "good", other: "neutral" } as const;
const CHIP = "inline-flex items-center rounded-full border px-3 py-1.5 text-xs font-bold transition";
const ON = "border-[#174734] bg-[#174734] text-white";
const OFF = "border-[#d8d3c6] bg-white hover:border-[#174734]";

const sum = (lines: MoneyLine[], pick: (line: MoneyLine) => number) => lines.reduce((total, line) => total + pick(line), 0);
const count = (many: number, word: string) => `${formatNumber(many)} ${word}${many === 1 ? "" : "s"}`;

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="min-w-0 rounded-2xl border border-[#ece8dc] bg-white px-2 py-3 text-center shadow-sm">
      <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#9c7a20]">{label}</p>
      <p className="my-0.5 text-xl font-bold sm:text-2xl">{value}</p>
      <p className="text-xs text-[#6b705c]">{note}</p>
    </div>
  );
}

function refunded(line: MoneyLine, today: string): string | null {
  if (line.refunds.length === 0) return null;
  const day = shortDay(line.refunds.at(-1)!.day, today);
  const amount = line.refunds.reduce((total, refund) => total + refund.amount, 0);
  return line.collected > 0 ? `${formatCurrencyPrecise(amount)} refunded ${day}` : `Refunded ${day}`;
}

export default async function MoneyPage({ base, params }: { base: "/invoices" | "/transactions"; params: MoneyParams }) {
  const [user, permissions] = await Promise.all([getCurrentUser(), getRolePermissions()]);
  const allowed = (href: string) => Boolean(user && isPathAllowedForRole(href, user.role, permissions));
  const money = allowed("/transactions");

  const today = phoenixToday();
  const search = String(params.q ?? "").trim();
  // A search looks through everything unless dates were picked too.
  const timeframe = isTransactionTimeframe(params.timeframe) ? params.timeframe : search ? "all" : "last-30-days";
  const { startDate, endDate } = getTransactionDateRange(timeframe, new Date(`${today}T00:00:00Z`), params.start, params.end);
  const view = VIEWS.find((option) => option.value === params.show) ?? VIEWS[0];
  const method = (money && params.method) || "all";
  const sort = LIST_SORTS.includes(params.sort as ListSort) ? (params.sort as ListSort) : null;
  const dir = params.dir === "asc" ? "asc" : "desc";

  const { lines: all, missingBankDays } = await loadMoneyList({ startDate, endDate, today });
  if (money && missingBankDays) after(fillBankDays);

  const owed = all.filter((line) => line.owed > 0);
  const late = owed.filter((line) => line.state === "overdue");
  const methods = Array.from(new Set(all.flatMap((line) => line.paidWith))).sort();
  const matching = all.filter((line) => matchesSearch(line, search) && (method === "all" || line.paidWith.includes(method)));
  const lines = sortMoneyLines(
    matching.filter((line) => !view.states || view.states.includes(line.state)),
    sort,
    dir,
  );
  const collected = sum(matching, (line) => line.collected);
  const fees = sum(matching, (line) => line.fee);

  const pages = Math.max(1, Math.ceil(lines.length / PER_PAGE));
  const page = Math.min(Math.max(1, Math.trunc(Number(params.page)) || 1), pages);
  const shown = lines.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  const current: Record<string, string> = {
    ...(search && { q: search }),
    ...(view.value !== "all" && { show: view.value }),
    ...(isTransactionTimeframe(params.timeframe) && { timeframe }),
    ...(timeframe === "custom" && { start: startDate, end: endDate }),
    ...(method !== "all" && { method }),
    ...(sort && { sort, dir }),
  };
  const href = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(current);
    for (const [name, value] of Object.entries(changes)) {
      if (value === null) next.delete(name);
      else next.set(name, value);
    }
    return next.size ? `${base}?${next}` : base;
  };
  const dates = PERIODS.map((option) => ({
    ...option,
    // Custom starts from the dates on screen.
    href: href({ timeframe: option.value, start: option.value === "custom" ? startDate : null, end: option.value === "custom" ? endDate : null }),
  }));
  const ways = ["all", ...Array.from(new Set(method === "all" ? methods : [...methods, method]))].map((name) => ({
    value: name,
    label: name === "all" ? "All" : name,
    href: href({ method: name === "all" ? null : name }),
  }));
  const heading = (key: ListSort, label: string) => (
    <Link href={href({ sort: key, dir: sort === key && dir === "desc" ? "asc" : "desc" })} className="hover:text-[#174734]">
      {label}
      {sort === key && (dir === "asc" ? " \u2191" : " \u2193")}
    </Link>
  );

  const more = [
    { label: "Log Job Costs", href: "/job-costs" },
    { label: "Ask for a Saved Card", href: "/invoices/migration" },
    { label: "Job Costing Analytics", href: "/job-costing-analytics" },
  ].filter((item) => allowed(item.href));
  const exportParams = new URLSearchParams({ start: startDate, end: endDate, method, q: search });

  const bankColumn = money && all.some((line) => line.bank.length > 0 || line.onTheWay);
  const columns = {
    "--cols": money
      ? `minmax(0,1.3fr) minmax(0,1.7fr) 82px 92px minmax(0,1.15fr) 82px 72px 62px 84px${bankColumn ? " 84px" : ""}`
      : "minmax(0,1.3fr) minmax(0,2fr) 90px 130px 110px",
  } as CSSProperties;
  const ROW = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 px-4 tabular-nums min-[88rem]:[grid-template-columns:var(--cols)]";
  const WIDE = "hidden min-[88rem]:block";
  const dash = <span className="text-[#b9b4a4]">-</span>;

  const bankOf = (line: MoneyLine): ReactNode =>
    line.bank.length > 0
      ? line.bank.map((deposit) => (
          <Link
            key={deposit.payoutId}
            href={`${href({ deposit: deposit.payoutId })}#deposits`}
            className="ml-2 underline decoration-[#cfc9b8] underline-offset-2 hover:decoration-[#174734]"
          >
            {shortDay(deposit.day, today)}
          </Link>
        ))
      : line.onTheWay
        ? "On the way"
        : dash;

  return (
    <PageShell>
      <PageHeader
        kicker="Financial"
        title="Invoices & Payments"
        actions={
          <>
            {allowed("/invoices/create") && (
              <Link href="/invoices/create" className={buttonClass("primary")}>
                <PlusIcon size={16} /> Create Invoices
              </Link>
            )}
            {money && (
              <a href={`/api/transactions/export?${exportParams}`} className={buttonClass("secondary")}>
                Export CSV
              </a>
            )}
            {more.length > 0 && (
              <details className="relative">
                <summary className={`${buttonClass("secondary")} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
                  More <ChevronDownIcon size={16} />
                </summary>
                <div className="absolute right-0 z-20 mt-2 w-60 overflow-hidden rounded-xl border border-[#ece8dc] bg-white py-1 shadow-lg">
                  {more.map((item) => (
                    <Link key={item.href} href={item.href} className="block px-4 py-2.5 text-sm font-semibold hover:bg-[#faf9f4]">
                      {item.label}
                    </Link>
                  ))}
                </div>
              </details>
            )}
          </>
        }
      />

      <section className={`grid gap-2 sm:gap-3 ${money ? "grid-cols-2 lg:grid-cols-4" : "grid-cols-1"}`}>
        <Tile
          label="Unpaid"
          value={formatCurrency(sum(owed, (line) => line.owed))}
          note={
            owed.length === 0
              ? "Everyone is paid up"
              : `${count(owed.length, "invoice")}, ${late.length === owed.length ? (late.length === 2 ? "both overdue" : "overdue") : `${late.length || "none"} overdue`}`
          }
        />
        {money && (
          <>
            <Tile
              label="Collected"
              value={formatCurrency(collected)}
              note={count(
                sum(matching, (line) => line.payments),
                "payment",
              )}
            />
            <Tile label="Tips" value={formatCurrency(sum(matching, (line) => line.tip))} note="Included in collected" />
            <Tile label="After Fees" value={formatCurrency(collected - fees)} note={`${formatCurrency(fees)} in fees`} />
          </>
        )}
      </section>

      {money && (
        <Suspense fallback={<div className="h-12 rounded-2xl bg-white shadow-sm" />}>
          <Deposits open={params.deposit ?? null} />
        </Suspense>
      )}

      <section className="rounded-2xl border border-[#ece8dc] bg-white shadow-sm" style={columns}>
        <div className="flex flex-wrap items-center gap-2 p-3.5">
          <form action={base} className="relative min-w-[240px] flex-1">
            <SearchIcon size={16} className="pointer-events-none absolute left-3 top-3 text-[#8b8d82]" />
            <input
              type="search"
              name="q"
              defaultValue={search}
              placeholder="Search customer or invoice #..."
              aria-label="Search customer or invoice number"
              className="w-full rounded-xl border border-[#d9d4c6] bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
            />
          </form>
          {VIEWS.map((option) => {
            const many = option.value === "all" || option.value === "paid" ? 0 : all.filter((line) => option.states?.includes(line.state)).length;
            return (
              <Link
                key={option.value}
                href={href({ show: option.value === "all" ? null : option.value })}
                scroll={false}
                className={`${CHIP} ${option === view ? ON : OFF}`}
              >
                {option.label}
                {many > 0 && <span className="ml-1.5 opacity-70">{many}</span>}
              </Link>
            );
          })}
          <ChoiceMenu label="Dates" value={timeframe} on={timeframe !== "last-30-days"} options={dates} />
          {money && <ChoiceMenu label="Paid With" value={method} on={method !== "all"} options={ways} />}
        </div>

        {timeframe === "custom" && (
          <form action={base} className="flex flex-wrap items-center gap-2 px-3.5 pb-3.5 text-sm">
            {Object.entries(current).map(
              ([name, value]) => name !== "start" && name !== "end" && <input key={name} type="hidden" name={name} value={value} />,
            )}
            <input type="date" name="start" defaultValue={startDate} aria-label="From" className="rounded-xl border border-[#d9d4c6] px-3 py-2" />
            to
            <input type="date" name="end" defaultValue={endDate} aria-label="To" className="rounded-xl border border-[#d9d4c6] px-3 py-2" />
            <button type="submit" className={buttonClass("primary")}>
              Show
            </button>
          </form>
        )}

        <div
          className={`${ROW} hidden border-t border-[#eee9dc] bg-[#f7f6f1] py-2 text-[11px] font-bold uppercase tracking-[0.05em] text-[#6b705c] min-[88rem]:grid`}
        >
          <span>{heading("name", "Customer")}</span>
          <span>Invoice</span>
          <span>{heading("sent", "Sent")}</span>
          <span>{heading("paid", "Paid")}</span>
          {money && <span>Paid With</span>}
          <span className="text-right">{heading("invoice", "Amount")}</span>
          {money && (
            <>
              <span className="text-right">{heading("tip", "Tip")}</span>
              <span className="text-right">{heading("fee", "Fee")}</span>
              <span className="text-right">{heading("collected", "Collected")}</span>
              {bankColumn && <span className="text-right">In Bank</span>}
            </>
          )}
        </div>

        {shown.length === 0 && (
          <p className="border-t border-[#eee9dc] p-6 text-center text-sm text-[#6b705c]">
            {view.value === "unpaid" || view.value === "overdue" ? "Everyone is paid up." : "Nothing matches."}
          </p>
        )}
        {shown.map((line) => {
          const open = line.state === "overdue" || line.state === "unpaid";
          const left =
            open && line.invoiceTotal !== null && Math.abs(line.owed - line.invoiceTotal) > 0.005 ? `, ${formatCurrencyPrecise(line.owed)} left` : "";
          const pill = (
            <Badge tone={TONE[line.state]}>
              {line.stateLabel}
              {left}
            </Badge>
          );
          const back = refunded(line, today);
          const sent = [
            line.sent ? shortDay(line.sent, today) : "",
            open && line.due && line.due !== line.sent?.slice(0, 10) ? `due ${shortDay(line.due, today)}` : "",
          ]
            .filter(Boolean)
            .join(", ");
          const settled = line.state === "paid" && line.paidOn;

          return (
            <div key={line.id} className={`${ROW} border-t border-[#eee9dc] py-2.5 text-sm`}>
              <div className="min-w-0">
                {line.clientId ? (
                  <Link href={`/customers/${encodeURIComponent(line.clientId)}`} className="block truncate font-bold hover:underline">
                    {line.name}
                  </Link>
                ) : (
                  <span className="block truncate font-bold">{line.name}</span>
                )}
                {/* Phone: everything else, on a line or two. */}
                <p className="text-xs text-[#6b705c] min-[88rem]:hidden">
                  {[
                    line.number,
                    line.work,
                    sent && !settled && `sent ${sent}`,
                    settled && `paid ${shortDay(line.paidOn, today)}`,
                    ...(money
                      ? [
                          line.paidWith.join(" and "),
                          line.tip !== 0 && `${formatCurrencyPrecise(line.tip)} tip`,
                          line.fee !== 0 && `${formatCurrencyPrecise(line.fee)} fee`,
                          back,
                          line.bank.length > 0
                            ? `in bank ${line.bank.map((deposit) => shortDay(deposit.day, today)).join(" and ")}`
                            : line.onTheWay && "on the way to the bank",
                        ]
                      : []),
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </p>
              </div>
              <p className="text-right font-bold min-[88rem]:hidden">
                {formatCurrencyPrecise(settled && money ? line.collected : (line.invoiceTotal ?? line.collected))}
                {!settled && <span className="block">{pill}</span>}
              </p>

              <span className={`${WIDE} truncate text-[13px] text-[#6b705c]`}>{[line.number, line.work].filter(Boolean).join(", ") || dash}</span>
              <span className={`${WIDE} text-[13px] text-[#6b705c]`}>{sent || dash}</span>
              <span className={WIDE}>{settled ? shortDay(line.paidOn, today) : pill}</span>
              {money && <span className={`${WIDE} truncate`}>{back ? <Badge tone="warn">{back}</Badge> : line.paidWith.join(" and ") || dash}</span>}
              <b className={`${WIDE} text-right`}>{line.invoiceTotal === null ? dash : formatCurrencyPrecise(line.invoiceTotal)}</b>
              {money && (
                <>
                  <b className={`${WIDE} text-right text-[#166534]`}>{line.tip !== 0 ? formatCurrencyPrecise(line.tip) : dash}</b>
                  <span className={`${WIDE} text-right text-[13px] text-[#6b705c]`}>{line.fee !== 0 ? formatCurrencyPrecise(line.fee) : dash}</span>
                  <b className={`${WIDE} text-right`}>{line.payments || line.refunds.length ? formatCurrencyPrecise(line.collected) : dash}</b>
                  {bankColumn && <span className={`${WIDE} text-right text-[13px] text-[#6b705c]`}>{bankOf(line)}</span>}
                </>
              )}
            </div>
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
