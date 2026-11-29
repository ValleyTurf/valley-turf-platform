// Pure helpers for the truck maintenance log (no database).

export type TruckServiceEntry = {
  id: string;
  service_date: string; // YYYY-MM-DD
  odometer_miles: number | null;
  service_type: string;
  vendor: string | null;
  cost: number | null;
  notes: string | null;
  next_due_miles: number | null;
  next_due_date: string | null;
  created_at?: string;
};

export const SERVICE_TYPE_SUGGESTIONS = [
  "Oil change",
  "Tire rotation",
  "New tires",
  "Brakes",
  "Air filter",
  "Battery",
  "Fluids",
  "Registration",
  "Insurance",
  "Inspection / emissions",
  "Repair",
  "Odometer reading",
];

export const SOON_MILES = 500;
export const SOON_DAYS = 30;

export function normalizeType(type: string): string {
  return type.trim().toLowerCase().replace(/\s+/g, " ");
}

// Highest odometer reading logged so far.
export function currentOdometer(entries: TruckServiceEntry[]): number | null {
  let best: number | null = null;
  for (const e of entries) {
    if (e.odometer_miles !== null && (best === null || e.odometer_miles > best)) best = e.odometer_miles;
  }
  return best;
}

// Adds whole months to a YYYY-MM-DD date, keeping the day where possible
// (Jan 31 + 1 month = Feb 28/29).
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const total = m - 1 + months;
  const year = y + Math.floor(total / 12);
  const month = ((total % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Math.min(d, lastDay);
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function daysBetween(from: string, to: string): number {
  return Math.round((new Date(`${to}T12:00:00Z`).getTime() - new Date(`${from}T12:00:00Z`).getTime()) / 86_400_000);
}

export type DueStatus = "overdue" | "soon" | "ok";

export type DueItem = {
  serviceType: string;
  lastDone: string;
  lastOdometer: number | null;
  nextDueMiles: number | null;
  nextDueDate: string | null;
  milesLeft: number | null; // negative = past due
  daysLeft: number | null; // negative = past due
  status: DueStatus;
};

// One row per service type: the most recent entry of that type that has a
// due miles or due date, with how far off it is from today / the odometer.
export function dueItems(entries: TruckServiceEntry[], today: string): DueItem[] {
  const odometer = currentOdometer(entries);
  const latest = new Map<string, TruckServiceEntry>();

  for (const e of entries) {
    const key = normalizeType(e.service_type);
    const current = latest.get(key);
    const isNewer =
      !current ||
      e.service_date > current.service_date ||
      (e.service_date === current.service_date && (e.created_at ?? "") > (current.created_at ?? ""));
    if (isNewer) latest.set(key, e);
  }

  const items: DueItem[] = [];

  for (const e of latest.values()) {
    if (e.next_due_miles === null && e.next_due_date === null) continue;

    const milesLeft =
      e.next_due_miles !== null && odometer !== null ? e.next_due_miles - odometer : null;
    const daysLeft = e.next_due_date !== null ? daysBetween(today, e.next_due_date) : null;

    let status: DueStatus = "ok";
    if ((milesLeft !== null && milesLeft <= 0) || (daysLeft !== null && daysLeft < 0)) status = "overdue";
    else if ((milesLeft !== null && milesLeft <= SOON_MILES) || (daysLeft !== null && daysLeft <= SOON_DAYS)) {
      status = "soon";
    }

    items.push({
      serviceType: e.service_type.trim(),
      lastDone: e.service_date,
      lastOdometer: e.odometer_miles,
      nextDueMiles: e.next_due_miles,
      nextDueDate: e.next_due_date,
      milesLeft,
      daysLeft,
      status,
    });
  }

  const rank: Record<DueStatus, number> = { overdue: 0, soon: 1, ok: 2 };
  return items.sort((a, b) => rank[a.status] - rank[b.status] || a.serviceType.localeCompare(b.serviceType));
}

export function describeDue(item: DueItem): string {
  const parts: string[] = [];

  if (item.milesLeft !== null) {
    parts.push(
      item.milesLeft <= 0
        ? `${Math.abs(item.milesLeft).toLocaleString("en-US")} miles past due`
        : `${item.milesLeft.toLocaleString("en-US")} miles left`
    );
  } else if (item.nextDueMiles !== null) {
    parts.push(`due at ${item.nextDueMiles.toLocaleString("en-US")} miles (add an odometer reading)`);
  }

  if (item.daysLeft !== null) {
    parts.push(
      item.daysLeft < 0
        ? `${Math.abs(item.daysLeft)} days past due`
        : item.daysLeft === 0
          ? "due today"
          : `${item.daysLeft} days left`
    );
  }

  return parts.join(", ");
}
