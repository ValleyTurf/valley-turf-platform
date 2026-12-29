// (480) 555-0123, the one way a phone number is shown. Saved numbers are
// kept this way by the database (migration 171); this covers the ones that
// arrive as +14805550123 from calls and texts.
export function formatPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  const ten = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (ten.length !== 10 || /[^\d\s().+-]/.test(raw)) return raw;
  return `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}`;
}
