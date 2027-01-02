// Our schedule says "Monthly Full Cleaning", and older invoices "Maintenance
// Plus - Monthly". Customers see "Full Cleaning" and "Monthly Maintenance",
// everywhere: the portal, the confirm page, the pay page and the invoice
// PDF. Pure, so it's tested.

import { serviceLabel } from "@/lib/serviceLabel";

// Just the service, with the customer's name already gone. Anything we
// don't recognize is left exactly as written.
export function customerLineName(description: string): string {
  const name = description.trim();
  if (/^maintenance( plus)?\s*[-\u2013\u2014]\s*monthly$/i.test(name)) return "Monthly Maintenance";
  if (/^(full( cleaning)?\s*[-\u2013\u2014]\s*monthly|monthly full cleaning)$/i.test(name)) return "Full Cleaning";
  return name;
}

// A visit or job title. Older ones start with the customer's name.
export function customerServiceName(title: string | null): string {
  const whole = customerLineName((title ?? "").replace(/\s[\u2013\u2014]\s/g, " - "));
  return customerLineName(serviceLabel(whole) ?? "") || "Turf cleaning";
}
