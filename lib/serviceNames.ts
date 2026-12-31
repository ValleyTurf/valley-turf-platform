// Our schedule says "Smith - Full - Monthly" and "Maintenance Plus -
// Monthly". Customers see "Full Cleaning" and "Monthly Maintenance",
// everywhere: the portal, the confirm page, the pay page and the invoice
// PDF. Pure, so it's tested.

// Just the service, with the customer's name already gone. Anything we
// don't recognize is left exactly as written.
export function customerLineName(description: string): string {
  const name = description.trim();
  if (/^maintenance( plus)?\s*[-\u2013\u2014]\s*monthly$/i.test(name)) return "Monthly Maintenance";
  if (/^full( cleaning)?\s*[-\u2013\u2014]\s*monthly$/i.test(name)) return "Full Cleaning";
  return name;
}

// A visit or job title, which starts with the customer's name.
export function customerServiceName(title: string | null): string {
  const trimmed = (title ?? "").trim();
  if (customerLineName(trimmed) !== trimmed) return customerLineName(trimmed);
  const dash = trimmed.search(/ [-\u2013\u2014] /);
  const service = dash === -1 ? trimmed : trimmed.slice(dash + 3).trim();
  return customerLineName(service) || "Turf cleaning";
}
