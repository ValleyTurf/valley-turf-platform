// Why someone said no, picked on the quote page. Optional: a required
// question would get people to just close the page. Kept at the front of
// quotes.response_note, so it needs no column of its own.
export const NOT_READY = "I'm not ready yet";

export const DECLINE_REASONS = [
  "The price is too high",
  NOT_READY,
  "I went with someone else",
  "I'll clean it myself",
  "Something else",
];

export function declineNote(reason: unknown, note: unknown): string | null {
  const picked = DECLINE_REASONS.find((r) => r === reason);
  const typed = String(note ?? "").trim().slice(0, 1000);
  return [picked, typed].filter(Boolean).join(": ") || null;
}

export function declineReason(responseNote: string | null): string | null {
  return DECLINE_REASONS.find((r) => responseNote === r || responseNote?.startsWith(`${r}: `)) ?? null;
}
