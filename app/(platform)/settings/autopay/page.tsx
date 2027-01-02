export const dynamic = "force-dynamic";
export const revalidate = 0;

// Who is on autopay and who could be, and the switch for invoicing as soon as
// a visit is done.
import Link from "@/app/components/Link";
import { Badge, buttonClass, Card, PageHeader, PageShell } from "@/app/components/ui";
import { supabaseServer } from "@/lib/supabase-server";
import { setAutoInvoice } from "./actions";
import { DEFAULT_AUTOPAY_SCHEDULE, describeAutopaySchedule, isAutopayTiming } from "@/lib/autopayTiming";

type PaymentMethodRow = {
  jobber_client_id: string;
  stripe_payment_method_id: string | null;
  card_brand: string | null;
  card_last4: string | null;
  autopay_enabled: boolean;
  enrollment_token: string | null;
  created_at: string | null;
  card_saved_at?: string | null;
  autopay_timing: string | null;
  autopay_day_of_month: number | null;
  autopay_delay_days: number | null;
};

type CustomerRow = {
  jobber_client_id: string;
  first_name: string | null;
  last_name: string | null;
};

type DisplayRow = {
  jobberClientId: string;
  name: string;
  cardBrand: string | null;
  cardLast4: string | null;
  createdAt: string | null;
  // "charged on the 1st of each month" etc. (migration 105). null for
  // rows where it isn't meaningful (no card, or a customer who has no
  // enrollment row at all).
  scheduleLabel: string | null;
};

function formatDate(value: string | null): string {
  if (!value) {
    return "Unknown date";
  }

  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Phoenix",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(value));
}

function cardLabel(brand: string | null, last4: string | null): string {
  if (!brand && !last4) {
    return "No card on file";
  }

  const brandLabel = brand ? brand[0].toUpperCase() + brand.slice(1) : "Card";

  return last4 ? `${brandLabel} ending in ${last4}` : brandLabel;
}

function Group({ title, tone, rows }: { title: string; tone: "good" | "warn" | "neutral"; rows: DisplayRow[] }) {
  if (rows.length === 0) return null;
  return (
    <Card title={title} actions={<Badge tone={tone}>{rows.length}</Badge>}>
      <ul className={rows.some((row) => row.cardLast4) ? undefined : "gap-x-8 sm:columns-2"}>
        {rows.map((row) => (
          <li key={row.jobberClientId} className="flex items-center justify-between gap-4 border-t border-[#eee9dc] py-2 text-sm">
            <Link
              href={`/customers/${encodeURIComponent(row.jobberClientId)}?tab=billing`}
              className="min-w-0 truncate font-semibold hover:underline"
            >
              {row.name}
            </Link>
            {(row.cardLast4 || row.cardBrand) && (
              <span className="text-right text-[#6b705c]">
                {cardLabel(row.cardBrand, row.cardLast4)}
                {row.createdAt && ` since ${formatDate(row.createdAt)}`}
                {row.scheduleLabel && <span className="block text-xs">Charged {row.scheduleLabel}</span>}
              </span>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default async function AutopaySettingsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error: pageError } = await searchParams;

  // Automatic invoicing (lib/autoInvoice.ts, migration 137).
  const { data: autoInvoiceRow, error: autoInvoiceError } = await supabaseServer
    .from("auto_invoice_settings")
    .select("enabled")
    .eq("id", 1)
    .maybeSingle();
  const autoInvoiceOn = autoInvoiceRow?.enabled === true;

  const baseColumns =
    "jobber_client_id, stripe_payment_method_id, card_brand, card_last4, autopay_enabled, enrollment_token, created_at, autopay_timing, autopay_day_of_month, autopay_delay_days";

  // card_saved_at is migration 134; read without it until that has been run.
  const withDate = await supabaseServer.from("customer_payment_methods").select(`${baseColumns}, card_saved_at`);
  const rows = withDate.error ? (await supabaseServer.from("customer_payment_methods").select(baseColumns)).data : withDate.data;

  const paymentRows = (rows as unknown as PaymentMethodRow[] | null) ?? [];

  // Everyone with an active recurring job (same definition the visit
  // generator uses), so the page can also answer "who ISN'T on autopay
  // yet" -- the people worth sending the enrollment link to.
  const { data: recurringJobRows } = await supabaseServer
    .from("jobber_jobs")
    .select("jobber_client_id")
    .eq("source", "native")
    .not("job_status", "in", "(archived,completed)")
    .not("recurrence_frequency", "is", null)
    .not("jobber_client_id", "is", null);

  const recurringClientIds = Array.from(new Set((recurringJobRows ?? []).map((r) => r.jobber_client_id as string)));

  const clientIds = Array.from(new Set([...paymentRows.map((r) => r.jobber_client_id), ...recurringClientIds]));

  const { data: customerRows } = clientIds.length
    ? await supabaseServer.from("customers").select("jobber_client_id, first_name, last_name").in("jobber_client_id", clientIds)
    : { data: [] as CustomerRow[] };

  const nameByClientId = new Map(
    ((customerRows as CustomerRow[] | null) ?? []).map((c) => [
      c.jobber_client_id,
      `${c.first_name ?? ""} ${c.last_name ?? ""}`.trim() || "(unnamed customer)",
    ]),
  );

  const toDisplayRow = (r: PaymentMethodRow): DisplayRow => ({
    jobberClientId: r.jobber_client_id,
    name: nameByClientId.get(r.jobber_client_id) ?? "(unknown customer)",
    cardBrand: r.card_brand,
    cardLast4: r.card_last4,
    createdAt: r.stripe_payment_method_id ? (r.card_saved_at ?? r.created_at) : r.created_at,
    scheduleLabel: r.stripe_payment_method_id
      ? describeAutopaySchedule(
          isAutopayTiming(r.autopay_timing)
            ? {
                timing: r.autopay_timing,
                dayOfMonth: r.autopay_day_of_month,
                delayDays: r.autopay_delay_days,
              }
            : DEFAULT_AUTOPAY_SCHEDULE,
        )
      : null,
  });

  const onAutopayIds = new Set(paymentRows.filter((r) => r.stripe_payment_method_id && r.autopay_enabled).map((r) => r.jobber_client_id));

  const paymentRowByClientId = new Map(paymentRows.map((r) => [r.jobber_client_id, r]));

  const recurringNotOnAutopay: DisplayRow[] = recurringClientIds
    .filter((id) => !onAutopayIds.has(id))
    .map((id) => {
      const existing = paymentRowByClientId.get(id);

      // Someone here can still have a card saved with autopay switched
      // off -- show that card rather than "No card on file".
      return existing?.stripe_payment_method_id
        ? { ...toDisplayRow(existing), scheduleLabel: null }
        : {
            jobberClientId: id,
            name: nameByClientId.get(id) ?? "(unknown customer)",
            cardBrand: null,
            cardLast4: null,
            createdAt: null,
            scheduleLabel: null,
          };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const autopayOn = paymentRows
    .filter((r) => r.stripe_payment_method_id && r.autopay_enabled)
    .map(toDisplayRow)
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "") || a.name.localeCompare(b.name));

  const cardOnFileAutopayOff = paymentRows
    .filter((r) => r.stripe_payment_method_id && !r.autopay_enabled)
    .map(toDisplayRow)
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "") || a.name.localeCompare(b.name));

  const enrollmentStartedNotCompleted = paymentRows
    .filter((r) => !r.stripe_payment_method_id && r.enrollment_token)
    .map(toDisplayRow)
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "") || a.name.localeCompare(b.name));

  return (
    <PageShell>
      <PageHeader
        kicker="Settings"
        title="Autopay"
        actions={
          <Link href="/settings" className={buttonClass("secondary")}>
            Back to Settings
          </Link>
        }
      />

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="font-bold">
            Invoice as soon as a visit is marked done <Badge tone={autoInvoiceOn ? "good" : "neutral"}>{autoInvoiceOn ? "On" : "Off"}</Badge>
          </p>
          <form action={setAutoInvoice}>
            <input type="hidden" name="enabled" value={autoInvoiceOn ? "false" : "true"} />
            <button type="submit" className={buttonClass("secondary")}>
              {autoInvoiceOn ? "Turn Off" : "Turn On"}
            </button>
          </form>
        </div>
        {autoInvoiceError && <p className="mt-2 text-sm font-bold text-[#9c7a20]">Run migration 137 in Supabase to use this.</p>}
        {pageError && <p className="mt-2 text-sm font-bold text-red-700">{pageError}</p>}
      </Card>

      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Group title="On Autopay" tone="good" rows={autopayOn} />
        <div className="space-y-5">
          <Group title="Card Saved, Autopay Off" tone="warn" rows={cardOnFileAutopayOff} />
          <Group title="Started Signing Up, Didn't Finish" tone="warn" rows={enrollmentStartedNotCompleted} />
          <Group title="On a Plan, Not on Autopay" tone="neutral" rows={recurringNotOnAutopay} />
        </div>
      </div>
    </PageShell>
  );
}
