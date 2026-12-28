// Turns the messages copied out of Jobber into rows for jobber_messages
// (migration 166), and works out whose they are. Pure; the import page is
// app/(platform)/settings/jobber-messages.

// One message as saved in the file.
export type SavedMessage = {
  id: string;
  via: string;
  name: string;
  date: string; // "Feb 07, 2025"
  time: string; // "1:40PM", Phoenix
  to: string;
  by: string;
  subject: string;
  status: string;
  type: string;
  opened: string;
  from?: string;
  to2?: string;
  body?: string;
};

export type MessageRow = {
  id: string;
  jobber_client_id: string | null;
  client_name: string | null;
  contact: string | null;
  channel: "sms" | "email";
  direction: "inbound" | "outbound";
  type: string;
  subject: string | null;
  body: string | null;
  sent_by: string | null;
  status: string | null;
  sent_at: string;
  opened_on: string | null;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (n: number) => String(n).padStart(2, "0");

function toDate(value: string): string | null {
  const match = /^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$/.exec(value.trim());
  const month = match ? MONTHS.indexOf(match[1]) : -1;
  return match && month >= 0 ? `${match[3]}-${pad(month + 1)}-${pad(Number(match[2]))}` : null;
}

export function toSentAt(date: string, time: string): string | null {
  const day = toDate(date);
  const match = /^(\d{1,2}):(\d{2})\s*([AP])M$/i.exec(time.trim());
  if (!day || !match) return null;
  const hour = (Number(match[1]) % 12) + (match[3].toUpperCase() === "P" ? 12 : 0);
  return `${day}T${pad(hour)}:${match[2]}:00-07:00`;
}

// "+18165822538" and "(816) 582-2538" are the same phone.
export function contactKey(value: string | null | undefined): string | null {
  const text = (value ?? "").trim().toLowerCase();
  if (text.includes("@")) return text.split(/[\s,;]+/)[0];
  const digits = text.replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : null;
}

const nameKey = (value: string | null | undefined) => (value ?? "").toLowerCase().replace(/\s+/g, " ").trim();

const orNull = (value: string | undefined) => {
  const text = value?.trim();
  return text && text !== "-" ? text : null;
};

export function toMessageRow(m: SavedMessage): MessageRow | null {
  const sentAt = toSentAt(m.date, m.time);
  if (!m.id || !sentAt) return null;
  const inbound = m.type.toLowerCase().includes("from client");
  return {
    id: m.id,
    jobber_client_id: null,
    client_name: orNull(m.name),
    contact: contactKey(inbound ? m.from ?? m.to : m.to2 ?? m.to),
    channel: m.via === "Email" ? "email" : "sms",
    direction: inbound ? "inbound" : "outbound",
    type: m.type,
    subject: orNull(m.subject),
    body: orNull(m.body),
    sent_by: orNull(m.by),
    status: orNull(m.status),
    sent_at: sentAt,
    opened_on: toDate(m.opened),
  };
}

export type KnownCustomer = { id: string; names: (string | null)[]; contacts: (string | null)[] };

// Phone or email first. When a couple shares one, the name decides. A name
// alone only counts when exactly one customer has it.
export function customerFinder(
  customers: KnownCustomer[]
): (row: Pick<MessageRow, "contact" | "client_name">) => string | null {
  const byContact = new Map<string, Set<string>>();
  const byName = new Map<string, Set<string>>();
  const add = (map: Map<string, Set<string>>, key: string | null, id: string) => {
    if (key) map.set(key, (map.get(key) ?? new Set()).add(id));
  };
  for (const c of customers) {
    for (const contact of c.contacts) add(byContact, contactKey(contact), c.id);
    for (const name of c.names) add(byName, nameKey(name) || null, c.id);
  }
  return (row) => {
    const contacts = row.contact ? byContact.get(row.contact) : undefined;
    const names = byName.get(nameKey(row.client_name));
    if (contacts?.size === 1) return [...contacts][0];
    if (contacts && names) {
      const both = [...contacts].filter((id) => names.has(id));
      if (both.length === 1) return both[0];
    }
    return names?.size === 1 ? [...names][0] : null;
  };
}
