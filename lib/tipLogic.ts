// Pure helpers for the "leave a tip for your crew" page (app/tip/[token]),
// linked from autopay receipts. Autopay customers never see the Pay Now
// page, which is where tipping happens, so this is their way to tip.
export const TIP_PRESETS_DOLLARS = [10, 20, 25];
export const MAX_TIP_CENTS = 50_000;

// "12", "12.5", "$12.50" -> 1250. Returns an error for anything that is not
// a positive amount up to the maximum.
export function parseTipCents(input: string | null | undefined): { cents: number } | { error: string } {
  const cleaned = (input ?? "").replace(/[$,\s]/g, "");

  if (!cleaned) return { error: "Pick or enter a tip amount." };
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return { error: "Enter the tip as a dollar amount, like 15 or 15.50." };

  const cents = Math.round(Number(cleaned) * 100);

  if (!Number.isFinite(cents) || cents < 100) return { error: "The smallest tip is $1." };
  if (cents > MAX_TIP_CENTS) return { error: `The largest tip here is $${MAX_TIP_CENTS / 100}.` };

  return { cents };
}

export function tipUrlFor(baseUrl: string, publicToken: string | null | undefined): string | null {
  return publicToken ? `${baseUrl}/tip/${publicToken}` : null;
}
