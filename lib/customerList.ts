// Everyone on Customers, in one read: it searches as he types, so the whole
// list goes to the page.
import "server-only";
import { loadCustomerActivity } from "@/lib/customerStages";
import { customerStage, type Stage } from "@/lib/customerStage";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { cityName } from "@/lib/marketSummary";
import type { RecurrenceFrequency } from "@/lib/nativeRecurrence";
import { formatPhone } from "@/lib/phoneFormat";
import { phoenixDayOf, phoenixToday } from "@/lib/phoenixDate";
import { supabaseServer } from "@/lib/supabase-server";
import { fetchHoldsByClient } from "@/lib/vacationHoldData";
import { formatHoldRange, holdStatus } from "@/lib/vacationHoldLogic";

export type CustomerLine = {
  id: string;
  name: string;
  stage: Stage | "canceled";
  company: string | null;
  phone: string | null;
  email: string | null;
  street: string | null;
  city: string | null;
  plans: RecurrenceFrequency[];
  next: string | null;
  last: string | null;
  revenue: number;
  profit: number | null;
  tags: string[];
  hold: string | null;
  added: string;
  why: string | null;
};

type Row = {
  jobber_client_id: string;
  full_name: string | null;
  first_name: string | null;
  last_name: string | null;
  company_name: string | null;
  email: string | null;
  phone: string | null;
  address_line_1: string | null;
  city: string | null;
  tags: string[] | null;
  created_at: string;
  permanently_canceled_at: string | null;
  permanently_canceled_reason: string | null;
};

export async function loadCustomerList(): Promise<{ customers: CustomerLine[]; today: string }> {
  const today = phoenixToday();
  const [people, activity, money, profits, holds] = await Promise.all([
    fetchAllRows<Row>((from, to) =>
      supabaseServer
        .from("customers")
        .select(
          "jobber_client_id, full_name, first_name, last_name, company_name, email, phone, address_line_1, city, tags, created_at, permanently_canceled_at, permanently_canceled_reason",
        )
        .order("jobber_client_id")
        .range(from, to),
    ),
    loadCustomerActivity(),
    fetchAllRows<{ jobber_client_id: string; lifetime_collected: number | string | null }>((from, to) =>
      supabaseServer.from("customer_financials").select("jobber_client_id, lifetime_collected").order("jobber_client_id").range(from, to),
    ),
    fetchAllRows<{ jobber_client_id: string; total_estimated_profit: number | string | null }>((from, to) =>
      supabaseServer.from("customer_profit_summary").select("jobber_client_id, total_estimated_profit").order("jobber_client_id").range(from, to),
    ),
    fetchHoldsByClient(today),
  ]);
  const problem = people.error ?? money.error;
  if (problem) throw new Error(problem.message);

  const paid = new Map(money.data.map((row) => [row.jobber_client_id, Number(row.lifetime_collected ?? 0)]));
  const profit = new Map(profits.data.map((row) => [row.jobber_client_id, Number(row.total_estimated_profit ?? 0)]));

  return {
    today,
    customers: people.data
      .map((row): CustomerLine => {
        const id = row.jobber_client_id;
        const { plans, lastVisit, nextVisit } = activity.get(id) ?? { plans: [], lastVisit: null, nextVisit: null };
        const revenue = paid.get(id) ?? 0;
        const name = row.full_name || [row.first_name, row.last_name].filter(Boolean).join(" ") || row.company_name || "Unnamed Customer";
        const hold = (holds.get(id) ?? []).find((window) => holdStatus(window, today) === "active");
        return {
          id,
          name,
          stage: row.permanently_canceled_at ? "canceled" : customerStage({ plans: plans.length, lastVisit, nextVisit, paid: revenue > 0 }, today),
          company: row.company_name && row.company_name !== name ? row.company_name : null,
          phone: row.phone ? formatPhone(row.phone) : null,
          email: row.email,
          street: row.address_line_1,
          city: cityName(row.city),
          plans,
          next: nextVisit,
          last: lastVisit,
          revenue,
          profit: profit.get(id) ?? null,
          tags: row.tags ?? [],
          hold: hold ? `On hold ${formatHoldRange(hold, today)}` : null,
          added: phoenixDayOf(row.created_at),
          why: row.permanently_canceled_reason,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}
