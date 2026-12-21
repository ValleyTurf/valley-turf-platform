// Pure helpers for the AI CFO monthly memo (Ryan, 2026-12-20, top-10
// list 14 #4). No database or AI calls here so it can be tested.

export function previousMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function monthStartEnd(month: string): { start: string; end: string } {
  const [y, m] = month.split("-").map(Number);
  const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  return { start: `${month}-01`, end };
}

export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

// Percent change from `before` to `after`, rounded to a whole number;
// null when there's nothing to compare against.
export function pctChange(before: number, after: number): number | null {
  if (!Number.isFinite(before) || !Number.isFinite(after) || before === 0) return null;
  return Math.round(((after - before) / Math.abs(before)) * 100);
}

export type CategoryMove = { category: string; before: number; after: number; change: number };

// Expense categories that changed the most between two months (largest
// dollar change first).
export function biggestMoves(
  before: Record<string, number>,
  after: Record<string, number>,
  limit = 5
): CategoryMove[] {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...keys]
    .map((category) => {
      const b = round2(before[category] ?? 0);
      const a = round2(after[category] ?? 0);
      return { category, before: b, after: a, change: round2(a - b) };
    })
    .filter((m) => m.change !== 0)
    .sort((x, y) => Math.abs(y.change) - Math.abs(x.change))
    .slice(0, limit);
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

// The instructions given to the AI. Kept here so the wording is easy to
// find and tweak.
export function memoSystemPrompt(businessName: string): string {
  return [
    `You are the part-time CFO for ${businessName}, a small artificial turf cleaning company in Queen Creek, Arizona run by its owner.`,
    "Write the owner's monthly memo from the facts JSON you are given. Use only those facts: never invent numbers, causes or events. If a fact is missing or null, don't guess at it.",
    "Format, in plain text with these exact section titles on their own lines:",
    "HEADLINE - one sentence: the month's profit and the single most important thing about it.",
    "WHAT CHANGED AND WHY - 3 to 6 short bullet lines starting with '- ', each naming a number and what drove it (revenue, visits, cost per visit, expense categories, recurring customers won or lost, autopay failures, unlogged job costs).",
    "CASH - 1 to 3 bullet lines on cash in the bank, money owed by customers, and anything that looks tight.",
    "THREE THINGS TO DO - exactly 3 numbered, specific, doable actions for this month, each tied to a number above.",
    "Rules: plain English, no jargon, no em dashes or curly quotes (use plain hyphens and straight quotes), dollars rounded to whole dollars unless under $10, percentages rounded. If job costs are missing for many visits, say profit per visit may be overstated. Keep it under 300 words.",
  ].join("\n");
}
