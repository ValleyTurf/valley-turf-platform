import { describe, expect, it } from "vitest";
import { communityInvoiceTitle, invoiceEmailSubject } from "@/lib/invoiceSubject";

const base = { invoiceNumber: "INV-2027-0001", businessName: "Valley Turf Revival" };

describe("invoice email subject", () => {
  it("names the month and the community", () => {
    expect(invoiceEmailSubject({ ...base, customerName: "Lehi Cove", issueDate: "2027-01-01" })).toBe(
      "January 2027 Invoice - Lehi Cove (INV-2027-0001) from Valley Turf Revival"
    );
    expect(communityInvoiceTitle("Hampton Villas", "2027-01-31")).toBe("January 2027 Invoice - Hampton Villas");
  });

  it("stays plain for a person", () => {
    expect(invoiceEmailSubject({ ...base, customerName: "Sarah Smith", issueDate: "2027-01-01" })).toBe(
      "Invoice INV-2027-0001 from Valley Turf Revival"
    );
  });

  it("stays plain without a name or a date", () => {
    expect(communityInvoiceTitle(null, "2027-01-01")).toBeNull();
    expect(communityInvoiceTitle("Lehi Cove", null)).toBeNull();
  });
});
