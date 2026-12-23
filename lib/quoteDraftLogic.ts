// Pure rules for unfinished quote forms (no server imports: the public
// form, the API route and Leads share them).
import { normalizeEmail, normalizePhone } from "@/lib/matching";

export type QuoteDraftInput = {
  fullName: string;
  email: string;
  phone: string;
  street: string;
  city: string;
  zip: string;
  turfSizeRange: string;
  notes: string;
  howHeard: string;
};

export const DRAFT_KEEP_DAYS = 30;
// Someone can switch apps and come back, so a draft only shows once the
// form has been quiet this long.
export const DRAFT_QUIET_MINUTES = 30;

export function hasReachablePhone(phone: string | null | undefined): boolean {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length === 10 || (digits.length === 11 && digits.startsWith("1"));
}

export function hasReachableEmail(email: string | null | undefined): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test((email ?? "").trim());
}

// Worth saving only when there's a full phone number or email to use.
export function draftIsReachable(d: { phone?: string | null; email?: string | null }): boolean {
  return hasReachablePhone(d.phone) || hasReachableEmail(d.email);
}

// True when the same person sent the form (or became a lead) at or after
// the draft was started, so there's nothing left to follow up.
export function draftWasFinished(
  draft: { phone: string | null; email: string | null; created_at: string },
  leads: { phone: string | null; email: string | null; created_at: string | null }[]
): boolean {
  const phone = hasReachablePhone(draft.phone) ? normalizePhone(draft.phone) : null;
  const email = hasReachableEmail(draft.email) ? normalizeEmail(draft.email) : null;
  const started = new Date(draft.created_at).getTime();
  return leads.some(
    (lead) =>
      lead.created_at !== null &&
      new Date(lead.created_at).getTime() >= started &&
      ((phone !== null && normalizePhone(lead.phone) === phone) ||
        (email !== null && normalizeEmail(lead.email) === email))
  );
}
