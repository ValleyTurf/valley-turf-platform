// What every recurring plan is called, in one place (Ryan, 2027-01-02), so
// Customers, Jobs, Campaigns and the job forms match the Schedule. What
// customers read (quotes, the portal) says "every 2 months" in plain words.
// Pure, so it's tested.
import type { RecurrenceFrequency } from "@/lib/nativeRecurrence";

// Most often first.
export const PLAN_NAMES: Record<RecurrenceFrequency, string> = {
  weekly: "Weekly",
  biweekly: "Biweekly",
  monthly: "Monthly",
  bimonthly: "Bimonthly",
  quarterly: "Quarterly",
  triannual: "Triannual",
  semiannual: "Semi-Annual",
  annual: "Annual",
};
export const PLANS = Object.keys(PLAN_NAMES) as RecurrenceFrequency[];

export const planName = (frequency: string | null | undefined): string | null =>
  frequency && frequency in PLAN_NAMES ? PLAN_NAMES[frequency as RecurrenceFrequency] : null;

// For the job forms, where it helps to say what the word means.
const MEANS: Partial<Record<RecurrenceFrequency, string>> = {
  biweekly: "every 2 weeks",
  bimonthly: "every 2 months",
  quarterly: "every 3 months",
  triannual: "every 4 months",
  semiannual: "every 6 months",
};
export const FREQUENCY_OPTIONS: { value: string; label: string }[] = [
  { value: "one_time", label: "One-Time" },
  ...PLANS.map((plan) => ({ value: plan, label: MEANS[plan] ? `${PLAN_NAMES[plan]} (${MEANS[plan]})` : PLAN_NAMES[plan] })),
];

// A service name the color rules in Settings, Schedule Colors read, so a plan
// has the color its visits have. Monthly plans switch between maintenance and
// full cleanings; they keep the maintenance color.
export const planService = (plan: RecurrenceFrequency): string => (plan === "monthly" ? "Maintenance - Monthly" : `${PLAN_NAMES[plan]} Turf Cleaning`);
