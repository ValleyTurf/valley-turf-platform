// Everyone on Customers, in one read: it searches as he types, so the whole
// list goes to the page.
import "server-only";
import { loadCustomerActivity, type PlanPrice } from "@/lib/customerStages";
import { customerStage, type Stage } from "@/lib/customerStage";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { cityName } from "@/lib/marketSummary";
import { formatPhone } from "@/lib/phoneFormat";
import { phoenixDayOf, phoenixToday } from "@/lib/phoenixDate";
import { supabaseServer } from "@/lib/supabase-server";
import { fetchHoldsByClient } from "@/lib/vacationHoldData";
import { formatHoldRange, holdStatus } from "@/lib/vacationHoldLogic";
import { allCustomers } from "@/lib/wholeTables";

export type CustomerLine = {
  id: string;
  name: string;
  stage: Stage | "canceled";
  company: string | null;
  phone: string | null;
  email: string | null;
  street: string | null;
  city: string | null;
  plans: PlanPrice[];
  next: string | null;
  last: string | null;
  revenue: number;
  tags: string[];
  hold: string | null;
  added: string;
  why: string | null;
};

export async function loadCustomerList(): Promise<{ customers: CustomerLine[]; today: string }> {
  const today = phoenixToday();
  const [people, activity, money, holds] = await Promise.all([
    allCustomers(),
    loadCustomerActivity(),
    fetchAllRows<{ jobber_client_id: string; lifetime_collected: number | string | null }>((from, to) =>
      supabaseServer.from("customer_financials").select("jobber_client_id, lifetime_collected").gt("lifetime_collected", 0).order("jobber_client_id").range(from, to),
    ),
    fetchHoldsByClient(today),
  ]);
  if (money.error) throw new Error(money.error.message);

  const paid = new Map(money.data.map((row) => [row.jobber_client_id, Number(row.lifetime_collected ?? 0)]));

  return {
    today,
    customers: people
      .map((row): CustomerLine => {
        const id = row.jobber_client_id;
        const { prices: plans, lastVisit, nextVisit } = activity.get(id) ?? { prices: [], lastVisit: null, nextVisit: null };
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
          tags: row.tags ?? [],
          hold: hold ? `On hold ${formatHoldRange(hold, today)}` : null,
          added: phoenixDayOf(row.created_at),
          why: row.permanently_canceled_reason,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}
