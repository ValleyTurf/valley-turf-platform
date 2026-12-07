// Plain-language pieces shared by the load-out page and email.
import { formatQuantity, type MaterialEstimate } from "@/lib/loadOutLogic";

export function describeEstimate(estimate: MaterialEstimate, unit: string): string {
  if (estimate.basis === "none") return "no history";
  const amount = `${formatQuantity(Math.round(estimate.quantity * 10) / 10)} ${unit}`;
  if (estimate.basis === "same_service") return `~${amount}`;
  if (estimate.basis === "customer") return `~${amount} (other services)`;
  return `~${amount} (from turf size)`;
}

export function loadOutDateLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, d))
  );
}

export function addDaysToDate(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + days));
  return next.toISOString().slice(0, 10);
}
