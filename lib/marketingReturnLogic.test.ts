import { describe, expect, it } from "vitest";
import {
  NOT_RECORDED,
  UNASSIGNED,
  buildChannelRows,
  channelForLead,
  channelForSpend,
  newCustomersFromInvoices,
} from "./marketingReturnLogic";

describe("channelForSpend", () => {
  it("maps common ad vendors", () => {
    expect(channelForSpend("GOOGLE *ADS1234", null)).toBe("google");
    expect(channelForSpend("Facebook", "boost post")).toBe("facebook");
    expect(channelForSpend("Nextdoor Inc", null)).toBe("nextdoor");
    expect(channelForSpend("Vistaprint", "door hangers")).toBe("flyer_door_hanger");
    expect(channelForSpend("Signarama", "yard signs")).toBe("yard_sign");
  });
  it("leaves unknown vendors unassigned", () => {
    expect(channelForSpend("Mystery Co", null)).toBe(UNASSIGNED);
    expect(channelForSpend(null, null)).toBe(UNASSIGNED);
  });
});

describe("channelForLead", () => {
  it("prefers what they said, then QR, then not recorded", () => {
    expect(channelForLead("google", "Website Form")).toBe("google");
    expect(channelForLead(null, "Website Form", "facebook")).toBe("facebook");
    expect(channelForLead("referral", "Website Form", "google")).toBe("referral");
    expect(channelForLead(null, "QR Scan")).toBe("qr_code");
    expect(channelForLead(null, "Website Form")).toBe(NOT_RECORDED);
  });
});

describe("newCustomersFromInvoices", () => {
  const invoices = [
    { clientId: "a", issueDate: "2026-10-05", amount: 150 },
    { clientId: "a", issueDate: "2026-11-05", amount: 150 },
    { clientId: "b", issueDate: "2026-01-10", amount: 100 },
    { clientId: "b", issueDate: "2026-11-10", amount: 100 },
    { clientId: "c", issueDate: "2026-09-01", amount: 90 },
  ];

  it("counts only customers whose first invoice is in the window, with their revenue since", () => {
    const result = newCustomersFromInvoices(invoices, "2026-10-01");
    expect(result).toEqual([{ clientId: "a", revenue: 300 }]);
  });
});

describe("buildChannelRows", () => {
  const result = buildChannelRows({
    spend: [
      { channel: "google", amount: 300 },
      { channel: "google", amount: 100 },
      { channel: "facebook", amount: 200 },
    ],
    leads: [{ channel: "google" }, { channel: "google" }, { channel: "google" }, { channel: "google" }, { channel: "facebook" }],
    customers: [
      { channel: "google", revenue: 600 },
      { channel: "google", revenue: 400 },
      { channel: NOT_RECORDED, revenue: 150 },
    ],
  });

  it("computes cost and return per channel", () => {
    const google = result.rows.find((r) => r.channel === "google")!;
    expect(google.spend).toBe(400);
    expect(google.costPerLead).toBe(100);
    expect(google.costPerCustomer).toBe(200);
    expect(google.returnPerDollar).toBe(2.5);
  });

  it("handles channels with no spend or no customers", () => {
    const facebook = result.rows.find((r) => r.channel === "facebook")!;
    expect(facebook.costPerCustomer).toBeNull();
    const none = result.rows.find((r) => r.channel === NOT_RECORDED)!;
    expect(none.returnPerDollar).toBeNull();
  });

  it("totals everything", () => {
    expect(result.total.spend).toBe(600);
    expect(result.total.leads).toBe(5);
    expect(result.total.customers).toBe(3);
    expect(result.total.revenue).toBe(1150);
  });
});
