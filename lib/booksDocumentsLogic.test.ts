import { describe, expect, it } from "vitest";
import { documentName, documentProblem, fileSizeLabel, isDocumentPath } from "./booksDocumentsLogic";

const id = "0f8fad5b-d9cb-469f-a165-70867728950e";

describe("books documents", () => {
  it("takes papers and pictures, not programs", () => {
    expect(documentProblem("Balance Sheet.PDF", 1000)).toBe(null);
    expect(documentProblem("ledger.xlsx", 1000)).toBe(null);
    expect(documentProblem("page.html", 1000) === null).toBe(false);
    expect(documentProblem("noending", 1000) === null).toBe(false);
    expect(documentProblem("a.pdf", 0) === null).toBe(false);
    expect(documentProblem("a.pdf", 60 * 1024 * 1024) === null).toBe(false);
  });
  it("keeps the file's own ending on a typed name", () => {
    expect(documentName("", "image.png")).toBe("image.png");
    expect(documentName("QuickBooks balance sheet", "image.png")).toBe("QuickBooks balance sheet.png");
    expect(documentName("Ledger.pdf", "x.pdf")).toBe("Ledger.pdf");
    expect(documentName('a/b"c', "x.pdf")).toBe("a b c.pdf");
  });
  it("only accepts paths it made, for that year", () => {
    expect(isDocumentPath(`2025/${id}.pdf`, 2025)).toBe(true);
    expect(isDocumentPath(`2025/${id}.pdf`, 2026)).toBe(false);
    expect(isDocumentPath(`2025/../${id}.pdf`, 2025)).toBe(false);
    expect(isDocumentPath(`2025/${id}.html`, 2025)).toBe(false);
  });
  it("reads sizes plainly", () => {
    expect(fileSizeLabel(300)).toBe("1 KB");
    expect(fileSizeLabel(2.5 * 1024 * 1024)).toBe("2.5 MB");
  });
});
