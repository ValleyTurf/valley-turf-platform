import { describe, expect, it } from "vitest";
import {
  NOT_RECORDED,
  UNASSIGNED,
  buildChannelRows,
  channelForLead,
  channelForSpend,
  isPhone,
  newCustomersByMonth,
  newCustomersFromInvoices,
  splitSpend,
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

describe("splitSpend", () => {
  const n2 = (channel: string, share: number, startsOn: string | null, endsOn: string | null) => ({
    vendor: "N2 Company",
    channel,
    share,
    startsOn,
    endsOn,
  });
  const rules = [
    n2("sky_crossing", 1, null, "2026-01-31"),
    n2("sky_crossing", 0.5, "2026-02-01", null),
    n2("seville", 0.5, "2026-02-01", "2026-06-30"),
    n2("dc_ranch", 0.5, "2026-07-01", null),
  ];
  const bill = (date: string, amount: number) => ({ vendor: "N2 Company", description: null, date, amount });

  it("splits a bill between the magazines it covered that month", () => {
    expect(splitSpend(bill("2026-01-05", 300), rules)).toEqual([{ channel: "sky_crossing", amount: 300 }]);
    expect(splitSpend(bill("2026-03-05", 520), rules)).toEqual([
      { channel: "sky_crossing", amount: 260 },
      { channel: "seville", amount: 260 },
    ]);
    expect(splitSpend(bill("2026-12-05", 520), rules)).toEqual([
      { channel: "sky_crossing", amount: 260 },
      { channel: "dc_ranch", amount: 260 },
    ]);
  });
  it("keeps what no rule covers visible, and falls back to the word list", () => {
    expect(splitSpend(bill("2026-12-05", 100), [n2("dc_ranch", 0.5, null, null)])).toEqual([
      { channel: "dc_ranch", amount: 50 },
      { channel: UNASSIGNED, amount: 50 },
    ]);
    expect(splitSpend({ vendor: "Facebook", description: null, date: "2026-12-05", amount: 20 }, rules)).toEqual([
      { channel: "facebook", amount: 20 },
    ]);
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
    expect(result).toEqual([{ clientId: "a", since: "2026-10-05", revenue: 300 }]);
  });
  it("groups them by the month they started", () => {
    expect(newCustomersByMonth(invoices, "2026-11-30", 3)).toEqual([
      { month: "2026-09", customers: 1, revenue: 90 },
      { month: "2026-10", customers: 1, revenue: 300 },
      { month: "2026-11", customers: 0, revenue: 0 },
    ]);
    expect(newCustomersByMonth(invoices, "2027-01-05", 12)[0].month).toBe("2026-02");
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

describe("isPhone", () => {
  it("tells a phone from a computer", () => {
    expect(isPhone("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)")).toBe(true);
    expect(isPhone("Mozilla/5.0 (Linux; Android 15; Pixel 9)")).toBe(true);
    expect(isPhone("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe(false);
    expect(isPhone(null)).toBe(false);
  });
});
