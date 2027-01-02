// What a job is called: just the service, one name for each (Ryan,
// 2027-01-02). The customer's name is shown beside it, never in it. The same
// names migration 179 gave the jobs already on file. Pure, so it's tested.
import type { RecurrenceFrequency } from "@/lib/nativeRecurrence";

export const ONE_TIME_SERVICES = ["Initial Full Cleaning", "Returning Full Cleaning", "Full Cleaning", "Spray Treatment"];

// Each with how often it's done, so picking one sets the schedule too.
export const PLAN_SERVICES: [string, RecurrenceFrequency][] = [
  ["Weekly Maintenance", "weekly"],
  ["Biweekly Maintenance", "biweekly"],
  ["Monthly Maintenance", "monthly"],
  ["Monthly Full Cleaning", "monthly"],
  ["Spray Only", "monthly"],
  ["Bimonthly Maintenance", "bimonthly"],
  ["Bimonthly Full Cleaning", "bimonthly"],
  ["Quarterly Full Cleaning", "quarterly"],
  ["Triannual Full Cleaning", "triannual"],
  ["Semi-Annual Full Cleaning", "semiannual"],
];

export const SERVICES = [...ONE_TIME_SERVICES, ...PLAN_SERVICES.map(([name]) => name)];
export const serviceFrequency = (service: string): RecurrenceFrequency | null => PLAN_SERVICES.find(([name]) => name === service)?.[1] ?? null;

const OLD_NAMES: [RegExp, string][] = [
  [/^initial( full)?( turf)?( cleaning)?$/i, "Initial Full Cleaning"],
  [/^full cleaning\s*-\s*returning( customer)?$/i, "Returning Full Cleaning"],
  [/^(maintenance\s*-\s*monthly|monthly maintenance plan|monthly( turf)? cleaning)$/i, "Monthly Maintenance"],
  [/^full\s*-\s*monthly$/i, "Monthly Full Cleaning"],
  [/^quarterly( turf)? cleaning$/i, "Quarterly Full Cleaning"],
  [/^bi-?monthly( turf)? cleaning$/i, "Bimonthly Full Cleaning"],
  [/^semi-?annual( turf)? cleaning$/i, "Semi-Annual Full Cleaning"],
  [/^bi-?weekly( turf)? maintenance$/i, "Biweekly Maintenance"],
  [/^spray only treatment$/i, "Spray Only"],
];

// A quote's service as a job title. Anything else is kept as written.
export function serviceTitle(service: string | null): string {
  const text = (service ?? "").trim();
  return OLD_NAMES.find(([old]) => old.test(text))?.[1] ?? SERVICES.find((name) => name.toLowerCase() === text.toLowerCase()) ?? (text || "Service");
}

// A monthly customer with full cleaning months gets one or the other, by the
// month. Every other job keeps its own title: a bimonthly plan or a one-time
// job for the same customer isn't a monthly visit.
export function visitTitle(date: string, jobTitle: string, frequency: string | null | undefined, fullCleaningMonths: number[] | null): string {
  if (frequency !== "monthly" || fullCleaningMonths === null) return jobTitle;
  return fullCleaningMonths.includes(Number(date.slice(5, 7))) ? "Monthly Full Cleaning" : "Monthly Maintenance";
}
