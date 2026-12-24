// The "How did you hear about us?" choices on the public quote form. Each
// value is a referral_sources.value (migrations 099, 128 and 154), so it can be
// saved straight onto the customer. QR Code is left out on purpose: those
// leads already come in through the QR scan path.
export const HOW_HEARD_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "google", label: "Google search" },
  { value: "facebook", label: "Facebook" },
  { value: "instagram", label: "Instagram" },
  { value: "tiktok", label: "TikTok" },
  { value: "nextdoor", label: "Nextdoor" },
  // The neighborhood magazines we advertise in (migration 154).
  { value: "sky_crossing", label: "Sky Crossing magazine" },
  { value: "dc_ranch", label: "DC Ranch magazine" },
  { value: "referral", label: "A friend or neighbor told me" },
  { value: "flyer_door_hanger", label: "Flyer or door hanger" },
  { value: "yard_sign", label: "Yard sign" },
  { value: "word_of_mouth", label: "Saw your truck or your work" },
  { value: "other", label: "Something else" },
];

// Anything not on the list (a tampered form post) is dropped, so a bad
// value can never break saving the lead or the customer.
export function cleanHowHeard(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").trim();
  return HOW_HEARD_OPTIONS.some((option) => option.value === trimmed) ? trimmed : null;
}
