import { describe, expect, it } from "vitest";
import { buildLines, quoteTotals, whereTheyStand, type LeadRow, type QuoteRow } from "./leadsAndQuotesLogic";

const NOW = new Date("2026-12-31T18:00:00Z"); // 11 AM in Phoenix
const lead = (id: string, over: Partial<LeadRow> = {}): LeadRow => ({
  id,
  created_at: "2026-12-16T19:31:00Z",
  status: "New",
  first_name: "Jamie",
  last_name: "Sample",
  email: null,
  phone: "4805550142",
  address: "1 Main St",
  city: "Mesa",
  state: "AZ",
  zip: "85201",
  address_formatted: null,
  address_validation_status: "accept",
  source: "Website Form",
  campaign_id: null,
  scan_count: null,
  notes: null,
  turf_size_range: null,
  sms_consent: true,
  jobber_client_id: null,
  ...over,
});
const quote = (id: string, over: Partial<QuoteRow> = {}): QuoteRow => ({
  id,
  quote_number: 1,
  created_at: "2026-12-16T19:50:00Z",
  status: "sent",
  lead_id: null,
  customer_id: null,
  recipient_name: "Jamie Sample",
  recipient_email: null,
  recipient_phone: "(480) 555-0142",
  recipient_address: "1 Main St, Mesa, AZ 85201-1234, USA",
  service_category: "Initial Full Cleaning",
  turf_size_range: null,
  price_total: 300,
  expires_at: "2027-01-15",
  sent_at: "2026-12-16T19:52:00Z",
  viewed_at: null,
  responded_at: null,
  response_note: null,
  created_by_name: "Ryan Gordon",
  jobber_job_id: null,
  job_creation_error: null,
  ...over,
});
const stand = (theirLead: LeadRow | null, quotes: QuoteRow[], noJob: string[] = []) => whereTheyStand(theirLead, quotes, new Set(noJob), NOW).state;
const build = (leads: LeadRow[], quotes: QuoteRow[], more: Partial<Parameters<typeof buildLines>[0]> = {}) =>
  buildLines({ leads, quotes, forms: [], reminders: [], noJob: new Set(), now: NOW, ...more });
const expired = { expires_at: "2026-12-20" };
const accepted = { status: "accepted", responded_at: "2026-12-18T01:00:00Z", jobber_job_id: "j1" };

describe("whereTheyStand", () => {
  it("follows a request from new to done", () => {
    expect(stand(lead("l"), [])).toBe("new");
    expect(stand(lead("l", { status: "contacted" }), [])).toBe("new");
    expect(stand(lead("l"), [quote("q", { status: "draft" })])).toBe("draft");
    expect(stand(lead("l"), [quote("q")])).toBe("sent");
    expect(stand(lead("l"), [quote("q", expired)])).toBe("expired");
    expect(stand(lead("l"), [quote("q", { ...expired, renewal_requested_at: "2026-12-22T00:00:00Z" })])).toBe("still");
    expect(stand(lead("l"), [quote("q", { status: "declined" })])).toBe("declined");
    expect(stand(lead("l"), [quote("q", accepted)])).toBe("accepted");
    expect(stand(lead("l", { status: "needs_info" }), [])).toBe("cant");
    expect(stand(lead("l", { status: "Lost" }), [quote("q")])).toBe("lost");
    expect(stand(lead("l", { status: "converted" }), [])).toBe("accepted");
  });

  it("keeps an accepted quote active until its job is made", () => {
    expect(stand(null, [quote("q", accepted)], ["q"])).toBe("stuck");
  });

  it("treats the other quotes as settled once they accept one", () => {
    expect(stand(null, [quote("a", accepted), quote("b")])).toBe("accepted");
  });

  it("goes back to active when a past customer gets a new quote", () => {
    const later = quote("b", { created_at: "2026-12-30T00:00:00Z", sent_at: "2026-12-30T00:00:00Z" });
    expect(stand(null, [quote("a", accepted), later])).toBe("sent");
    expect(whereTheyStand(null, [quote("a", accepted), later], new Set(), NOW).quote?.id).toBe("b");
  });
});

describe("buildLines", () => {
  it("puts a request and its quote on one line, with the dates", () => {
    const { lines } = build([lead("l")], [quote("q", { lead_id: "l" })], {
      reminders: [
        { quote_id: "q", sent_at: "2026-12-21T16:00:00Z" },
        { quote_id: "q", sent_at: "2026-12-18T16:00:00Z" },
      ],
    });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      section: "active",
      needsYou: false,
      status: "Sent 15 days ago",
      city: "Mesa",
      cameInLabel: "Dec 16",
      price: 300,
    });
    expect(lines[0].dates).toEqual([
      ["Quoted in", "21 min"],
      ["Sent", "Dec 16, 12:52 PM"],
      ["Opened", "Not yet"],
      ["First reminder", "Dec 18, 9:00 AM"],
      ["Second reminder", "Dec 21, 9:00 AM"],
    ]);
  });

  it("matches a quote to a request by phone, but never to a later request", () => {
    expect(build([lead("l")], [quote("q")]).lines).toHaveLength(1);
    const { lines } = build([lead("l", { created_at: "2026-12-30T00:00:00Z" })], [quote("q", accepted)]);
    expect(lines.map((line) => line.state)).toEqual(["new", "accepted"]);
  });

  it("shows quotes with no request, one line per person", () => {
    const { lines } = build([], [quote("a", expired), quote("b", { created_at: "2026-12-28T00:00:00Z", quote_number: 2 })]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      source: "Added by Ryan Gordon",
      address: "1 Main St, Mesa, AZ 85201",
      city: "Mesa",
      status: "Sent 15 days ago",
    });
    expect(lines[0].otherQuotes).toEqual([{ id: "a", label: "Quote 1, expired" }]);
  });

  it("folds a repeat request into the newer one", () => {
    const { lines } = build([lead("old"), lead("new", { created_at: "2026-12-31T16:12:00Z" })], []);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ leadId: "new", cameInLabel: "Today, 9:12 AM", status: "New, waiting 1 h 48 min" });
    expect(lines[0].earlierRequests).toEqual([{ id: "old", label: "Dec 16, 12:31 PM" }]);
  });

  it("puts people waiting on you first, then newest first", () => {
    const person = (id: string, phone: string, over: Partial<LeadRow> = {}) => lead(id, { phone, ...over });
    const { lines, speedLeads } = build(
      [
        person("sent", "4805550001", { created_at: "2026-12-30T00:00:00Z" }),
        person("waiting", "4805550002"),
        person("lost", "4805550003", { status: "lost" }),
      ],
      [quote("q", { lead_id: "sent", recipient_phone: null })],
      {
        forms: [
          {
            id: "f",
            updated_at: "2026-12-29T00:00:00Z",
            full_name: null,
            email: "a@example.com",
            phone: null,
            street: null,
            city: null,
            zip: null,
            turf_size_range: null,
            notes: null,
          },
        ],
      },
    );
    expect(lines.map((line) => line.key)).toEqual(["form-f", "lead-waiting", "lead-sent", "lead-lost"]);
    expect(lines[0]).toMatchObject({ name: "a@example.com", textsOk: false, status: "Didn't finish the form" });
    expect(speedLeads.filter((entry) => entry.waiting)).toHaveLength(1);
  });

  it("says why they declined, and which plan they picked", () => {
    const [declined] = build([], [quote("q", { status: "declined", response_note: "The price is too high: found one for $200" })]).lines;
    expect(declined).toMatchObject({ status: "Declined, price", why: "The price is too high: found one for $200", section: "declined" });
    expect(build([], [quote("q", { ...accepted, plan_choice: "monthly" })]).lines[0].status).toBe("Accepted, monthly maintenance");
  });
});

describe("quoteTotals", () => {
  it("leaves quotes still waiting out of the close rate", () => {
    const quotes = [
      quote("a", accepted),
      quote("b", expired),
      quote("c"),
      quote("d", { ...accepted, responded_at: "2026-01-01T00:00:00Z", sent_at: "2026-01-01T00:00:00Z" }),
    ];
    expect(quoteTotals(quotes, 90, NOW)).toEqual({ acceptedCount: 1, acceptedTotal: 300, closed: 2, closedAccepted: 1 });
  });
});
