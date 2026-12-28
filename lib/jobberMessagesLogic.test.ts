import { describe, expect, it } from "vitest";
import { contactKey, customerFinder, toMessageRow, toSentAt, type SavedMessage } from "./jobberMessagesLogic";

const saved = (over: Partial<SavedMessage> = {}): SavedMessage => ({
  id: "358141043", via: "Text message", name: "Pat Doe", date: "Feb 07, 2025", time: "1:40PM", to: "-", by: "-",
  subject: "", status: "Sent", type: "Text from client", opened: "-", from: "+14805550100", to2: "+19285550199",
  body: "Early on the 24th?", ...over,
});

describe("Jobber messages", () => {
  it("reads Jobber's dates as Phoenix time", () => {
    expect(toSentAt("Feb 07, 2025", "1:40PM")).toBe("2025-02-07T13:40:00-07:00");
    expect(toSentAt("Dec 01, 2026", "12:05AM")).toBe("2026-12-01T00:05:00-07:00");
    expect(toSentAt("Dec 01, 2026", "12:32PM")).toBe("2026-12-01T12:32:00-07:00");
    expect(toSentAt("", "1:40PM")).toBeNull();
  });

  it("files a customer's text as theirs, under their number", () => {
    expect(toMessageRow(saved())).toMatchObject({ direction: "inbound", channel: "sms", contact: "4805550100", sent_by: null, body: "Early on the 24th?" });
  });

  it("files ours as sent, and leaves the wording empty when it wasn't copied", () => {
    const row = toMessageRow(saved({ via: "Email", type: "Invoice sent", to: "Pat@Example.com", by: "Ryan Gordon", from: undefined, to2: undefined, body: undefined, opened: "Mar 23, 2025" }));
    expect(row).toMatchObject({ direction: "outbound", channel: "email", contact: "pat@example.com", sent_by: "Ryan Gordon", body: null, opened_on: "2025-03-23" });
  });

  it("compares phones by their last ten digits", () => {
    expect(contactKey("+1 (480) 555-0100")).toBe("4805550100");
    expect(contactKey("-")).toBeNull();
  });

  const find = customerFinder([
    { id: "pat", names: ["Pat Doe"], contacts: ["(480) 555-0100", null] },
    { id: "sam", names: ["Sam Doe"], contacts: ["4805550100"] },
    { id: "one", names: ["Lee One"], contacts: ["lee@example.com"] },
    { id: "a", names: ["Same Name"], contacts: [] },
    { id: "b", names: ["Same Name"], contacts: [] },
  ]);
  const row = (over: Partial<SavedMessage>) => toMessageRow(saved(over))!;

  it("uses the name when two customers share a phone", () => {
    expect(find(row({ name: "Sam  Doe" }))).toBe("sam");
    expect(find(row({ name: "Somebody Else" }))).toBeNull();
  });

  it("finds by email or an unmistakable name, and never guesses", () => {
    expect(find(row({ type: "Email to client", to2: "LEE@example.com", name: "Old Name" }))).toBe("one");
    expect(find(row({ from: undefined, name: "lee one" }))).toBe("one");
    expect(find(row({ from: "+14805559999", name: "Same Name" }))).toBeNull();
  });
});
