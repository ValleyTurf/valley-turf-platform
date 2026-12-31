import { describe, expect, it } from "vitest";
import { accountTitle, bankCheck } from "@/lib/bankAccountCard";

describe("accountTitle", () => {
  it("quiets the bank's capitals", () => {
    expect(accountTitle("PK CHECKING")).toBe("PK Checking");
    expect(accountTitle("2ND MORTGAGE FIXED RATE LOAN")).toBe("2nd Mortgage Fixed Rate Loan");
    expect(accountTitle("Everyday Savings")).toBe("Everyday Savings");
    expect(accountTitle(null)).toBe("Account");
  });
});

describe("bankCheck", () => {
  it("says whether we agree with the bank", () => {
    expect(bankCheck({ startingBalance: 10, difference: 0.4 })).toEqual({ label: "Balanced", tone: "good" });
    expect(bankCheck({ startingBalance: 10, difference: -12.5 })).toEqual({ label: "Off by $12.50", tone: "off" });
    expect(bankCheck({ startingBalance: 10, difference: null }).tone).toBe("none");
    expect(bankCheck({ startingBalance: null, difference: null }).label).toBe("Set starting balance");
  });
});
