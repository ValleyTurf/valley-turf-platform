// Who can go in a Text a Group, and who is due for a check-in. Pure, so it's
// tested; lib/groupText.ts reads the data.
import { firstNameToUse } from "@/lib/greeting";

export type GroupPerson = {
  id: string;
  name: string;
  city: string;
  tags: string[];
  // "Quarterly", for anyone on a plan.
  plan: string | null;
  // Days, "YYYY-MM-DD".
  lastVisit: string | null;
  nextVisit: string | null;
  lastTexted: string | null;
  // They wrote last and nobody has answered.
  waiting: boolean;
  canceled: boolean;
  // Why they're done with us, as marked on Customer Intelligence.
  no: string | null;
  // The day we said we'd reach out again.
  askAgain: string | null;
};

const days = (from: string, to: string): number => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

// Cleaned 5 and a half months to a year and a half ago, and nothing since:
// not on a plan, nothing booked, and they didn't ask us to stop.
export function dueForCheckIn(person: GroupPerson, today: string): boolean {
  if (person.plan || person.nextVisit || person.canceled || person.no || !person.lastVisit) return false;
  if (person.askAgain && person.askAgain > today) return false;
  const since = days(person.lastVisit, today);
  return since >= 165 && since <= 550;
}

// Why someone starts unchecked, or null.
export function leaveOut(person: GroupPerson, today: string): string | null {
  if (person.no) return person.no;
  if (person.waiting) return "waiting on a reply";
  if (person.lastTexted && days(person.lastTexted, today) < 14) return "texted lately";
  return null;
}

export function ago(day: string, today: string): string {
  const since = days(day, today);
  if (since < 1) return "today";
  if (since < 60) return `${since} day${since === 1 ? "" : "s"} ago`;
  const months = Math.round(since / 30.44);
  return months < 24 ? `${months} months ago` : `${Math.round(months / 12)} years ago`;
}

export const fillName = (body: string, name: string | null): string => body.replace(/\{first_name\}/gi, firstNameToUse(name) ?? "there");

// A tag or a city with how many people have it, most first.
export function countBy(people: GroupPerson[], values: (person: GroupPerson) => string[]): { value: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const person of people) for (const value of values(person)) if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  return Array.from(counts, ([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}
