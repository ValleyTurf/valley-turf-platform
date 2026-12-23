// Loads a year of tips by person for Timecards > Tips by Year (the W-2
// tip totals) and its CSV. Math in lib/tipYearLogic.ts.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { selectByIds } from "@/lib/selectByIds";
import { loadTipInputs } from "@/lib/tips";
import { summarizeTipYear } from "@/lib/tipYearLogic";
import { toPhoenixDateString } from "@/lib/phoenixDate";

export type TipLine = {
  paymentId: string;
  date: string;
  amount: number;
  customer: string;
  invoiceNumber: string | null;
  visitDate: string | null;
  people: string[]; // names, for hand-set tips
};

export type TipYearView = {
  year: number;
  people: { name: string; months: number[]; total: number }[];
  monthTotals: number[];
  total: number;
  unassigned: TipLine[];
  unassignedTotal: number;
  handSet: TipLine[];
  users: { id: string; name: string; active: boolean }[];
};

export async function loadTipYear(year: number): Promise<TipYearView> {
  const [inputs, usersResult] = await Promise.all([
    loadTipInputs(`${year}-01-01`, `${year}-12-31`),
    supabaseServer.from("users").select("id, name, active").order("name", { ascending: true }),
  ]);
  if (usersResult.error) throw new Error(`Could not load the team: ${usersResult.error.message}`);
  const users = (usersResult.data ?? []) as TipYearView["users"];
  const nameById = new Map(users.map((u) => [u.id, u.name]));

  const summary = summarizeTipYear(year, inputs.payments, inputs.visits, inputs.assignments, inputs.overrides);
  const unassignedIds = new Set(summary.unassignedIds);
  const listed = inputs.payments.filter(
    (p) => unassignedIds.has(p.jobber_payment_id) || inputs.overrides.has(p.jobber_payment_id)
  );

  const invoices = await selectByIds<{
    jobber_invoice_id: string;
    invoice_number: string | null;
    customer_name: string | null;
  }>(
    "jobber_invoices",
    "jobber_invoice_id, invoice_number, customer_name",
    "jobber_invoice_id",
    listed.map((p) => p.jobber_invoice_id)
  );
  const invoiceById = new Map(invoices.rows.map((i) => [i.jobber_invoice_id, i]));

  const visitDateByInvoice = new Map<string, string>();
  for (const v of inputs.visits) {
    const day = toPhoenixDateString(v.completed_at ?? v.start_at);
    if (!v.jobber_invoice_id || !day) continue;
    const current = visitDateByInvoice.get(v.jobber_invoice_id);
    if (!current || day > current) visitDateByInvoice.set(v.jobber_invoice_id, day);
  }

  const lines: TipLine[] = listed
    .map((p) => ({
      paymentId: p.jobber_payment_id,
      date: p.payment_date ?? "",
      amount: p.tip_amount,
      customer: invoiceById.get(p.jobber_invoice_id)?.customer_name || "Unknown customer",
      invoiceNumber: invoiceById.get(p.jobber_invoice_id)?.invoice_number ?? null,
      visitDate: visitDateByInvoice.get(p.jobber_invoice_id) ?? null,
      people: (inputs.overrides.get(p.jobber_payment_id) ?? []).map((id) => nameById.get(id) ?? "Unknown"),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  return {
    year,
    people: summary.people.map((p) => ({
      name: nameById.get(p.userId) ?? "Unknown",
      months: p.months,
      total: p.total,
    })),
    monthTotals: summary.monthTotals,
    total: summary.total,
    unassigned: lines.filter((l) => unassignedIds.has(l.paymentId)),
    unassignedTotal: summary.unassignedTotal,
    handSet: lines.filter((l) => l.people.length > 0),
    users,
  };
}
