// Shared formatting helpers that were genuinely identical (not just
// similar) across many pages.
//
// Most date formatting was deliberately left out of the original pass —
// it turned out to have real, meaningful variation (different fallback
// text, different timezone-anchoring approaches, different precision)
// rather than pure duplication, and consolidating it without being able
// to visually verify every page risked silently changing what people
// see. A follow-up pass confirmed formatDateOnly() below really was
// byte-for-byte identical across its callers and consolidated just that
// one; the timestamp+time formatters (settings/jobber, ActivityFeed,
// customers/page, team/page, customers/[id]'s formatDateTime) still have
// real per-page differences in fields shown and fallback text, so those
// stay local rather than being forced into one shape.

// Made once: building a formatter takes far longer than using it, and a page
// formats hundreds of figures.
const WHOLE_DOLLARS = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const CENTS = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const PLAIN = new Intl.NumberFormat("en-US");
const DAY = { month: "short", day: "numeric", year: "numeric" } as const;
const DAY_UTC = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...DAY });
const DAY_PHOENIX = new Intl.DateTimeFormat("en-US", { timeZone: "America/Phoenix", ...DAY });

export function toNumber(value: number | string | null | undefined): number {
  const parsed = Number(value ?? 0);

  return Number.isFinite(parsed) ? parsed : 0;
}

// Whole-dollar formatting — used on dashboards showing large aggregate
// figures (Revenue, Alerts, Customer Intelligence, Links & QR).
export function formatCurrency(
  value: number | string | null | undefined
): string {
  return WHOLE_DOLLARS.format(toNumber(value));
}

// Cents-precise formatting — used wherever a specific unit cost or rate
// matters (Materials, Equipment, Labor Rates, Job Costs, Team pay rate).
export function formatCurrencyPrecise(
  value: number | string | null | undefined
): string {
  return CENTS.format(toNumber(value));
}

export function formatNumber(
  value: number | string | null | undefined
): string {
  return PLAIN.format(toNumber(value));
}

// Formats a date-only value ("YYYY-MM-DD") or a full ISO timestamp as
// "Mon D, YYYY". Date-only values are anchored to local noon before
// formatting so the calendar day never shifts due to a UTC/local
// conversion landing on the wrong side of midnight. Full timestamps are
// shown as the Phoenix day: the server runs in UTC, so without the
// explicit timeZone anything after 5pm showed as the next day.
export function formatDateOnly(
  value: string | null | undefined,
  fallback = "—"
): string {
  if (!value) {
    return fallback;
  }

  const isTimestamp = value.includes("T");
  const date = new Date(isTimestamp ? value : `${value}T12:00:00Z`);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  // A plain date saved in a timestamp column (a quote's "Valid until") comes
  // back as exactly midnight UTC. It means that day, not 5pm the day before.
  const isPlainDate = !isTimestamp || date.getTime() % 86_400_000 === 0;

  return (isPlainDate ? DAY_UTC : DAY_PHOENIX).format(date);
}

export function formatPercent(
  value: number | string | null | undefined,
  { decimals = 1 }: { decimals?: number } = {}
): string {
  return new Intl.NumberFormat("en-US", {
    style: "percent",
    maximumFractionDigits: decimals,
  }).format(toNumber(value));
}
