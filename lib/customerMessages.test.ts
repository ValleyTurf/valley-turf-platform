import { describe, expect, it } from "vitest";
import {
  autopayReceiptText,
  invoiceText,
  overdueWording,
  quoteReminderWording,
  reviewAskMessage,
  visitReminderText,
} from "@/lib/customerMessages";
import { greetingFor } from "@/lib/greeting";
import { customerLineName, customerServiceName } from "@/lib/serviceNames";

const business = "Valley Turf Revival";

describe("greetingFor", () => {
  it("uses a person's first name", () => {
    expect(greetingFor("Christina Ruiz")).toBe("Hi Christina,");
    expect(greetingFor("ana vazquez")).toBe("Hi Ana,");
    // Last names that look like places.
    expect(greetingFor("Jane Park")).toBe("Hi Jane,");
    expect(greetingFor("Katie Holmes")).toBe("Hi Katie,");
  });
  it("says hello to businesses and communities", () => {
    for (const name of ["Hampton Villas", "Lehi Cove", "Sunrise HOA", "Plaid Knickers LLC"]) {
      expect(greetingFor(name)).toBe("Hello,");
    }
  });
  it("handles no name", () => {
    expect(greetingFor(null)).toBe("Hi there,");
    expect(greetingFor("  ")).toBe("Hi there,");
  });
});

describe("service names", () => {
  it("hides our schedule names", () => {
    expect(customerServiceName("Ruiz - Full - Monthly")).toBe("Full Cleaning");
    expect(customerServiceName("Christina Ruiz \u2014 Full - Monthly")).toBe("Full Cleaning");
    expect(customerServiceName("Jamie Sample - Maintenance Plus - Monthly")).toBe("Monthly Maintenance");
    expect(customerServiceName("Full - Monthly")).toBe("Full Cleaning");
    expect(customerLineName("Maintenance Plus - Monthly")).toBe("Monthly Maintenance");
  });
  it("leaves everything else as written", () => {
    expect(customerServiceName("Smith - Quarterly Turf Cleaning")).toBe("Quarterly Turf Cleaning");
    expect(customerLineName("Extra odor treatment - back yard")).toBe("Extra odor treatment - back yard");
  });
});

describe("overdueWording", () => {
  const input = {
    name: "Katie Ray",
    business,
    invoiceNumber: "INV-2026-0124",
    total: 200,
    dueDateLabel: "Dec 26, 2026",
    payUrl: "https://x/pay/1",
  };
  it("is friendly on day 2", () => {
    expect(overdueWording({ ...input, daysAfter: 2 }).text).toBe(
      "Hi Katie, a quick reminder from Valley Turf Revival that invoice INV-2026-0124 for $200.00 was due Dec 26. You can pay here: https://x/pay/1 Already paid? Just let us know."
    );
  });
  it("is plainer from day 5 on", () => {
    for (const daysAfter of [5, 7, 12]) {
      expect(overdueWording({ ...input, daysAfter }).text).toBe(
        "Hi Katie, this is Valley Turf Revival. Invoice INV-2026-0124 for $200.00 is still unpaid. Please pay here when you can: https://x/pay/1 If something isn't right, reply and we'll sort it out."
      );
    }
  });
  it("never says an invoice was due before it is", () => {
    expect(overdueWording({ ...input, daysAfter: -9 }).text).not.toContain("was due");
  });
});

describe("visitReminderText", () => {
  it("asks for waste and the gate, not pets", () => {
    const text = visitReminderText({ name: "Jamie Sample", business, dateLabel: "Friday, Jan 8 at 9:00 AM", confirmUrl: "https://x/c" });
    expect(text).toBe(
      "Hi Jamie, your turf cleaning with Valley Turf Revival is Friday, Jan 8 at 9:00 AM. Please confirm here: https://x/c Need a different day? Just reply. Before we arrive, please pick up any dog waste and unlock the gate. Thank you!"
    );
  });
});

describe("autopayReceiptText", () => {
  const input = { name: "Jamie Sample", total: 135, invoiceNumber: "1087", last4: "4242", bank: false };
  it("reads as Ryan approved it", () => {
    expect(autopayReceiptText({ ...input, tipUrl: "https://x/tip" })).toBe(
      "Hi Jamie, thank you! Your $135.00 turf cleaning was paid automatically with your card ending in 4242 (invoice 1087). Want to thank your crew? Leave a tip: https://x/tip"
    );
  });
  it("never says a bank payment is done", () => {
    const text = autopayReceiptText({ ...input, bank: true, last4: null });
    expect(text).toContain("has started from your bank account.");
    expect(text).not.toContain("was paid");
  });
});

describe("quoteReminderWording", () => {
  const input = { name: "Jamie Sample", business, quoteUrl: "https://x/q", goodThrough: "Jan 30" };
  it("changes between the first and second reminder", () => {
    expect(quoteReminderWording({ ...input, daysAfter: 2 }).text).toBe(
      "Hi Jamie, this is Valley Turf Revival. Did you get a chance to look at your quote? https://x/q Any questions, just reply."
    );
    expect(quoteReminderWording({ ...input, daysAfter: 5 }).text).toBe(
      "Hi Jamie, your turf cleaning quote from Valley Turf Revival is still good through Jan 30: https://x/q If now isn't the right time, you can tell us there too."
    );
  });
  it("leaves the date out when there isn't one", () => {
    expect(quoteReminderWording({ ...input, goodThrough: null, daysAfter: 5 }).text).toContain("is still good: https://x/q");
  });
});

describe("invoiceText", () => {
  it("says how much", () => {
    expect(invoiceText({ name: "Jamie Sample", business, total: 135, payUrl: "https://x/pay", autopayUrl: "https://x/auto" })).toBe(
      "Hi Jamie, this is Valley Turf Revival. Your invoice for $135.00 is ready: https://x/pay Thank you! Want future ones paid automatically? Set up autopay: https://x/auto"
    );
  });
});

describe("reviewAskMessage", () => {
  it("asks for a review, not a good one", () => {
    const text = reviewAskMessage({ name: "Jamie Sample", business, owner: "Ryan", url: "https://x/r/review" });
    expect(text).toBe(
      "Hi Jamie, it's Ryan with Valley Turf Revival. Thank you for having us out! Would you mind leaving us a quick Google review? It really helps a small business like ours: https://x/r/review"
    );
  });
});
