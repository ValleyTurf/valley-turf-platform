// Splits a one-line address ("123 Main St, Queen Creek, AZ 85142") into
// the street / city / state / zip fields a customer record keeps. Quotes
// only ever store the address as one line, so this is what lets a
// customer created from a quote land with real address fields instead
// of everything crammed into the street line. Anything it can't make
// sense of stays in the street line, same as before.
//
// A Valley city typed without a comma before it ("20151 W Jackson St
// Buckeye, AZ") is recognized by name.
const VALLEY_CITIES =
  "Anthem|Apache Junction|Arizona City|Avondale|Buckeye|Carefree|Casa Grande|Cave Creek|Chandler|Coolidge|El Mirage|Eloy|Florence|Fountain Hills|Gilbert|Glendale|Gold Canyon|Goodyear|Laveen|Litchfield Park|Maricopa|Mesa|New River|Paradise Valley|Peoria|Phoenix|Queen Creek|Rio Verde|San Tan Valley|Scottsdale|Sun City West|Sun City|Sun Lakes|Surprise|Tempe|Tolleson|Waddell|Wickenburg|Wittmann|Youngtown";
const ENDS_IN_CITY = new RegExp(`^(\\d.*\\s\\S+)\\s+(${VALLEY_CITIES})$`, "i");

function splitCityOffStreet(street: string): { street: string; city: string | null } {
  const match = street.match(ENDS_IN_CITY);
  return match ? { street: match[1], city: match[2] } : { street, city: null };
}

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
    // "Queen Creek, AZ, 85142"
    if (parts.length > 1 && /^(AZ|arizona)$/i.test(parts[parts.length - 1])) {
      state = "AZ";
      parts.pop();
    }
  } else if (parts.length === 1) {
    // "123 Main St Queen Creek AZ 85142" with no commas: pull a trailing
    // state/zip off, leave the rest as the street line.
    const tail = text.match(/^(.*?)[\s,]+([A-Za-z]{2})\s+(\d{5}(?:-\d{4})?)$/);
    if (tail) {
      const split = splitCityOffStreet(tail[1].trim());
      return { street: split.street || null, city: split.city, state: tail[2].toUpperCase(), zip: tail[3] };
    }
    return { street: text, city: null, state: null, zip: null };
  }

  const city = parts.length > 1 ? parts.pop() ?? null : null;
  const street = parts.join(", ") || null;
  if (street && !city) return { ...splitCityOffStreet(street), state, zip };

  return { street, city, state, zip };
}
