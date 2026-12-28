// Jobber's invoices, quotes and lead sources, from the file made out of its
// exports (migration 168). Pure; lib/jobberRecords.ts saves and loads.

export type SavedRecord = {
  kind: "invoice" | "quote";
  number: string;
  name: string;
  phone: string;
  email: string;
  title: string;
  status: string;
  items: string; // "Turf Fluff (1, $50.00), Extra Infill (1, $25.00)"
  total: number;
  discount: number;
  notes: string;
  turfSize: string;
  sentOn: string | null;
  closedOn: string | null;
};
export type SavedLead = { name: string; phone: string; email: string; source: string };

export type RecordItem = { name: string; price: number };

// Every quantity in the exports is 1, so the price is the line's total.
export function parseItems(text: string): RecordItem[] {
  return [...text.matchAll(/([\s\S]*?) \((-?[\d.,]+), (-?\$-?[\d,.]+)\)(?:, |$)/g)].map(([, name, , price]) => ({
    name: name.trim(),
    price: Number(price.replace(/[$,]/g, "")),
  }));
}

const SOURCES: Record<string, string> = {
  instagram: "instagram",
  ig: "instagram",
  facebook: "facebook",
  "tik tok": "tiktok",
  google: "google",
  "form submission/website": "website",
  "sky crossing": "sky_crossing",
  referral: "referral",
  "vehicle wrap": "truck_wrap",
  flyer: "flyer_door_hanger",
  yelp: "yelp",
  reddit: "reddit",
};

// The referral_sources value for Jobber's lead source. null for ones that
// don't say where someone heard of us: "Text Message", "Existing Client",
// a person's name.
export function toReferralSource(jobberSource: string): string | null {
  return SOURCES[jobberSource.trim().toLowerCase()] ?? null;
}
