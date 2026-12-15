// Splits a one-line address ("123 Main St, Queen Creek, AZ 85142") into
// the street / city / state / zip fields a customer record keeps. Quotes
// only ever store the address as one line, so this is what lets a
// customer created from a quote land with real address fields instead
// of everything crammed into the street line. Anything it can't make
// sense of stays in the street line, same as before.
export type ParsedAddress = {
  street: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
};

export function parseOneLineAddress(raw: string | null | undefined): ParsedAddress {
  const text = (raw ?? "").replace(/\s+/g, " ").trim();
  if (!text) return { street: null, city: null, state: null, zip: null };

  const parts = text.split(",").map((part) => part.trim()).filter(Boolean);
  // Drop a trailing country.
  if (parts.length > 1 && /^(usa|us|united states)$/i.test(parts[parts.length - 1])) parts.pop();

  let state: string | null = null;
  let zip: string | null = null;

  // "AZ 85142", "AZ", "85142" or "Arizona 85142" at the end.
  const last = parts[parts.length - 1] ?? "";
  const stateZip = last.match(/^([A-Za-z]{2}|arizona)\.?\s*(\d{5}(?:-\d{4})?)?$/i);
  const zipOnly = last.match(/^(\d{5}(?:-\d{4})?)$/);

  if (parts.length > 1 && stateZip) {
    state = /^arizona$/i.test(stateZip[1]) ? "AZ" : stateZip[1].toUpperCase();
    zip = stateZip[2] ?? null;
    parts.pop();
  } else if (parts.length > 1 && zipOnly) {
    zip = zipOnly[1];
    parts.pop();
  } else if (parts.length === 1) {
    // "123 Main St Queen Creek AZ 85142" with no commas: pull a trailing
    // state/zip off, leave the rest as the street line.
    const tail = text.match(/^(.*?)[\s,]+([A-Za-z]{2})\s+(\d{5}(?:-\d{4})?)$/);
    if (tail) {
      return { street: tail[1].trim() || null, city: null, state: tail[2].toUpperCase(), zip: tail[3] };
    }
    return { street: text, city: null, state: null, zip: null };
  }

  const city = parts.length > 1 ? parts.pop() ?? null : null;
  const street = parts.join(", ") || null;

  return { street, city, state, zip };
}
