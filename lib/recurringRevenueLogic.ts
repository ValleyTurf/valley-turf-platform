// Who joined and who left each month, for Recurring Revenue. Pure, so it's
// tested; the reading is in lib/recurringRevenue.ts.
//
// A customer joins once and leaves once (Ryan, 2027-01-01). It used to go
// by job, so moving from quarterly to monthly, or to a new job in the CRM,
// looked like somebody new: Sarah Tuckett "joined" in June 2026 after 23
// visits.
import type { RecurrenceFrequency } from "@/lib/nativeRecurrence";

const DAY = 86_400_000;
const PER_YEAR: Record<RecurrenceFrequency, number> = {
  // Weekly and every-2-weeks plans are one flat price a month however many
  // visits fall in it (Ryan, 2026-12-11), so they count once, not 4.3 times.
  weekly: 12,
  biweekly: 12,
  monthly: 12,
  bimonthly: 6,
  quarterly: 4,
  triannual: 3,
  semiannual: 2,
  annual: 1,
};

const HOW_OFTEN: Record<RecurrenceFrequency, string> = {
  weekly: "a month",
  biweekly: "a month",
  monthly: "a month",
  bimonthly: "every 2 months",
  quarterly: "a quarter",
  triannual: "every 4 months",
  semiannual: "every 6 months",
  annual: "a year",
};

export const isFrequency = (value: string | null): value is RecurrenceFrequency => value !== null && value in PER_YEAR;
export const monthlyValue = (price: number, frequency: RecurrenceFrequency) => (price * PER_YEAR[frequency]) / 12;
// "$562.50 every 6 months", the real price, not a monthly average.
export const planPrice = (price: number, frequency: RecurrenceFrequency): string =>
  `$${price.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(price) ? 0 : 2 })} ${HOW_OFTEN[frequency]}`;

// What a plan's specially priced visits add over the next 12 months: some
// customers pay more for a full cleaning four times a year (Raquel Mariscal,
// Patrick Durkin). Flat monthly plans don't go by the visit.
export function specialPrices(
  plan: { price: number; frequency: RecurrenceFrequency },
  visits: { day: string; done: boolean; priceOverride: number | null }[],
  today: string,
): number {
  if (plan.frequency === "weekly" || plan.frequency === "biweekly") return 0;
  const yearOut = new Date(Date.parse(today) + 365 * DAY).toISOString().slice(0, 10);
  return visits
    .filter((visit) => visit.priceOverride !== null && !visit.done && visit.day >= today && visit.day < yearOut)
    .reduce((sum, visit) => sum + visit.priceOverride! - plan.price, 0);
}

// The day a plan began: its first visit, done or booked. The saved start date
// is rewritten when a schedule is changed, so it can be months off.
export function planStart(visits: { day: string; done: boolean }[], savedStart: string | null, endedOn: string | null): string | null {
  const days = visits.filter((visit) => visit.done || !endedOn).map((visit) => visit.day);
  return days.sort()[0] ?? [savedStart, endedOn].flatMap((day) => day ?? []).sort()[0] ?? null;
}

// Plans closed in the old system never had a schedule saved here, only a
// name like "Jones - Quarterly Turf Cleaning".
export function frequencyFromTitle(title: string | null): RecurrenceFrequency | null {
  const text = title ?? "";
  if (/bi-?weekly/i.test(text)) return "biweekly";
  if (/weekly/i.test(text)) return "weekly";
  if (/bi-?monthly/i.test(text)) return "bimonthly";
  if (/semi-?annual/i.test(text)) return "semiannual";
  if (/tri-?annual/i.test(text)) return "triannual";
  if (/quarterly/i.test(text)) return "quarterly";
  if (/monthly|maintenance|spray only/i.test(text)) return "monthly";
  if (/annual/i.test(text)) return "annual";
  return null;
}

export type Plan = {
  clientId: string;
  name: string;
  price: number;
  frequency: RecurrenceFrequency;
  // First visit on it, or the first one planned.
  startedOn: string;
  // null while it's still going.
  endedOn: string | null;
};

export type Mover = {
  clientId: string;
  name: string;
  on: string;
  // "$562.50 every 6 months", one for each plan.
  prices: { price: number; frequency: RecurrenceFrequency }[];
  value: number;
  // First cleaning, when they were a customer well before the plan.
  customerSince: string | null;
};
export type MonthMoves = { joined: Mover[]; left: Mover[] };

const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY;

// A plan this soon after the last one ended is a change of plan, not
// somebody leaving and coming back. Long enough for a late visit on an
// every-6-months plan.
const SAME_STAY_DAYS = 270;
// A plan usually grows out of a first cleaning. That's the day they joined,
// not the visit three or six months later.
const LED_TO_PLAN_DAYS = 365;
const LONGER_CUSTOMER_DAYS = 60;

export function movesByMonth(plans: Plan[], cleanings: Map<string, string[]>): Map<string, MonthMoves> {
  const months = new Map<string, MonthMoves>();
  const add = (kind: keyof MonthMoves, on: string, of: Plan[], customerSince: string | null) => {
    const key = on.slice(0, 7);
    if (!months.has(key)) months.set(key, { joined: [], left: [] });
    months.get(key)![kind].push({
      clientId: of[0].clientId,
      name: of[0].name,
      on,
      prices: of.map(({ price, frequency }) => ({ price, frequency })),
      value: of.reduce((sum, plan) => sum + monthlyValue(plan.price, plan.frequency), 0),
      customerSince,
    });
  };

  const byClient = new Map<string, Plan[]>();
  for (const plan of plans) byClient.set(plan.clientId, [...(byClient.get(plan.clientId) ?? []), plan]);

  for (const [clientId, own] of byClient) {
    own.sort((a, b) => a.startedOn.localeCompare(b.startedOn));
    const stays: Plan[][] = [];
    for (const plan of own) {
      const stay = stays.at(-1);
      const open = stay?.some((other) => !other.endedOn);
      const lastEnd = stay
        ?.map((other) => other.endedOn ?? "")
        .sort()
        .at(-1);
      if (stay && (open || days(lastEnd!, plan.startedOn) <= SAME_STAY_DAYS)) stay.push(plan);
      else stays.push([plan]);
    }

    const done = [...(cleanings.get(clientId) ?? [])].sort();
    stays.forEach((stay, i) => {
      const began = stay[0].startedOn;
      const before = i === 0 ? done.filter((day) => day < began).at(-1) : undefined;
      const led = before && days(before, began) <= LED_TO_PLAN_DAYS ? before : began;
      // Some plans from the old system start, on paper, before the first
      // cleaning (Brett Puleio, Sally Gleason).
      const on = i === 0 && done[0] && led < done[0] ? done[0] : led;
      const since = done[0] && days(done[0], on) > LONGER_CUSTOMER_DAYS ? done[0] : null;
      add(
        "joined",
        on,
        stay.filter((plan) => plan.startedOn === began),
        since,
      );

      if (stay.some((plan) => !plan.endedOn)) return;
      const end = stay
        .map((plan) => plan.endedOn!)
        .sort()
        .at(-1)!;
      add(
        "left",
        end,
        stay.filter((plan) => days(plan.endedOn!, end) <= 31),
        null,
      );
    });
  }

  for (const month of months.values()) {
    month.joined.sort((a, b) => b.value - a.value);
    month.left.sort((a, b) => b.value - a.value);
  }
  return months;
}
