import { describe, expect, it } from "vitest";
import { onlyOwed } from "./outstandingInvoicesLogic";

describe("onlyOwed", () => {
  it("drops paid, draft and void invoices, whatever the case", () => {
    const rows = ["a", "b", "c", "d", "e"].map((id) => ({ jobber_invoice_id: id }));
    const kept = onlyOwed(rows, [
      { jobber_invoice_id: "a", status: "paid" },
      { jobber_invoice_id: "b", status: "DRAFT" },
      { jobber_invoice_id: "c", status: "void" },
      { jobber_invoice_id: "d", status: "sent" },
      { jobber_invoice_id: "e", status: null },
    ]);
    expect(kept.map((r) => r.jobber_invoice_id)).toEqual(["d", "e"]);
  });
});
