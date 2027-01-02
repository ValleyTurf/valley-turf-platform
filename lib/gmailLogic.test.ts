import { describe, expect, it } from "vitest";
import { stripHtml } from "./emailText";
import { customerAddresses, gmailQuery, isAutomaticReply, lookBack, toEmailRow, type GmailMessage } from "./gmailLogic";

const b64 = (text: string) => Buffer.from(text, "utf8").toString("base64url");
const customers = new Map([["pat@example.com", "c-pat"]]);
const OUR = ["owner@example.com"];

function email(headers: Record<string, string>, extra: Partial<GmailMessage["payload"]> = {}): GmailMessage {
  return {
    id: "g1",
    internalDate: "1766900000000",
    payload: {
      mimeType: "text/plain",
      headers: Object.entries({ "Message-ID": "<m1@mail>", Subject: "Turf", ...headers }).map(([name, value]) => ({ name, value })),
      body: { data: b64("See you Tuesday.\r\n\r\nOn Mon, Dec 1, 2026 at 4:36 PM Shop <shop@example.com> wrote:\r\n> Does Tuesday work?") },
      ...extra,
    },
  };
}

describe("customer emails", () => {
  it("never searches for our own people, robots or anyone left out", () => {
    const found = customerAddresses(
      [
        { clientId: "a", email: "Pat@Example.com" },
        { clientId: "b", email: "pat@example.com" },
        { clientId: "c", email: "owner@example.com" },
        { clientId: "d", email: "noreply@example.com" },
        { clientId: "e", email: "friend@example.com" },
        { clientId: "f", email: 'x"} OR {in:anywhere@example.com' },
        { clientId: "g", email: "" },
      ],
      OUR,
      new Set(["e"])
    );
    expect([...found]).toEqual([["pat@example.com", "a"]]);
  });

  it("asks Gmail only for those addresses", () => {
    expect(gmailQuery(["pat@example.com"], 4)).toBe('{from:"pat@example.com" to:"pat@example.com" cc:"pat@example.com"} -in:drafts -in:chats newer_than:4d');
  });

  it("keeps what the customer typed and drops the quoted thread", () => {
    expect(toEmailRow(email({ From: "Pat <pat@example.com>", To: "shop@example.com" }), "shop@example.com", OUR, customers)).toMatchObject({
      id: "<m1@mail>", jobber_client_id: "c-pat", direction: "inbound", subject: "Turf", body: "See you Tuesday.",
    });
  });

  it("files mail we sent under whoever it went to", () => {
    const row = toEmailRow(email({ From: "shop@example.com", To: '"Doe, Pat" <pat@example.com>, other@example.com' }), "shop@example.com", OUR, customers);
    expect(row).toMatchObject({ direction: "outbound", jobber_client_id: "c-pat" });
  });

  it("skips strangers who copied a customer, newsletters and trash", () => {
    expect(toEmailRow(email({ From: "vendor@example.com", To: "shop@example.com", Cc: "pat@example.com" }), "shop@example.com", OUR, customers)).toBeNull();
    expect(toEmailRow(email({ From: "pat@example.com", "List-Unsubscribe": "<mailto:x>" }), "shop@example.com", OUR, customers)).toBeNull();
    expect(toEmailRow({ ...email({ From: "pat@example.com" }), labelIds: ["TRASH"] }, "shop@example.com", OUR, customers)).toBeNull();
  });

  it("reads HTML-only mail and lists real attachments", () => {
    const row = toEmailRow(
      email({ From: "pat@example.com" }, {
        mimeType: "multipart/mixed",
        body: {},
        parts: [
          { mimeType: "text/html", body: { data: b64("<p>Gate code is 12 &amp; dog&#39;s inside</p>") } },
          { mimeType: "image/png", filename: "logo.png", headers: [{ name: "Content-ID", value: "<x>" }], body: {} },
          { mimeType: "application/pdf", filename: "hoa.pdf", body: {} },
        ],
      }),
      "shop@example.com", OUR, customers
    );
    expect(row).toMatchObject({ body: "Gate code is 12 & dog's inside", attachments: ["hoa.pdf"] });
    expect(stripHtml("a &amp;lt; b")).toBe("a &lt; b");
  });
});

describe("checking every 10 minutes", () => {
  const day = (iso: string) => iso.slice(0, 10);
  it("looks back a few days on the first check of the day, then an hour past the last one", () => {
    const now = new Date("2027-01-02T20:00:00Z");
    expect(lookBack(null, now, day)).toBe(4);
    expect(lookBack("2027-01-01T23:50:00Z", now, day)).toBe(4);
    expect(lookBack("2027-01-02T19:50:00Z", now, day)).toEqual(new Date("2027-01-02T18:50:00Z"));
    expect(gmailQuery(["a@b.co"], new Date("2027-01-02T18:50:00Z"))).toContain(`after:${Date.parse("2027-01-02T18:50:00Z") / 1000}`);
  });
  it("knows an automatic reply from a person", () => {
    expect(["Automatic reply: Invoice", "Out of office", "Accepted: Turf cleaning"].map(isAutomaticReply)).toEqual([true, true, true]);
    expect(["Re: Automatic billing question", "Reply needed", null].map(isAutomaticReply)).toEqual([false, false, false]);
  });
});
