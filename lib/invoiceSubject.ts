// A property manager can have several communities on one email address, so
// their invoices need the month and the community in the subject. People
// keep the plain subject. Pure, so it's tested.
import { isBusinessName } from "@/lib/greeting";

// "January 2027 Invoice - Lehi Cove", or null for a person.
export function communityInvoiceTitle(customerName: string | null | undefined, issueDate: string | null | undefined): string | null {
  const name = (customerName ?? "").trim();
  if (!name || !isBusinessName(name) || !/^\d{4}-\d{2}-\d{2}/.test(issueDate ?? "")) return null;
  const month = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" }).format(
    new Date(`${issueDate!.slice(0, 10)}T12:00:00Z`)
  );
  return `${month} Invoice - ${name}`;
}

export function invoiceEmailSubject({
  customerName,
  issueDate,
  invoiceNumber,
  businessName,
}: {
  customerName: string | null | undefined;
  issueDate: string | null | undefined;
  invoiceNumber: string;
  businessName: string;
}): string {
  const title = communityInvoiceTitle(customerName, issueDate);
  return title ? `${title} (${invoiceNumber}) from ${businessName}` : `Invoice ${invoiceNumber} from ${businessName}`;
}
