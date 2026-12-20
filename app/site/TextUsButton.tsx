// "Text us" button on every page of the marketing site (Ryan, 2026-12-20,
// top-10 list 13 #9). Opens a text to the CRM's texting number (Twilio,
// not the office line), so the conversation lands in Messages like any
// other customer text. Not shown if that number isn't configured.
const BRAND_GREEN = "#174734";

export function textNumber(): { href: string; display: string } | null {
  const raw = process.env.TWILIO_FROM_NUMBER ?? "";
  const digits = raw.replace(/\D/g, "");
  const ten = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (ten.length !== 10) return null;
  const body = encodeURIComponent("Hi! I'd like a quote for turf cleaning.");
  return {
    // "?&body=" works for both iPhone and Android.
    href: `sms:+1${ten}?&body=${body}`,
    display: `(${ten.slice(0, 3)}) ${ten.slice(3, 6)}-${ten.slice(6)}`,
  };
}

export default function TextUsButton() {
  const number = textNumber();
  if (!number) return null;

  return (
    <a
      href={number.href}
      aria-label="Text us"
      className="fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-full px-5 py-3 text-sm font-bold text-white shadow-lg transition hover:opacity-90"
      style={{ background: BRAND_GREEN }}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
        <path strokeLinecap="round" strokeLinejoin="round" d="M21 12c0 4.4-4 8-9 8-1.3 0-2.6-.2-3.7-.7L3 21l1.4-4.1C3.5 15.5 3 13.8 3 12c0-4.4 4-8 9-8s9 3.6 9 8Z" />
      </svg>
      {/* No number shown (Ryan, 2026-12-20): it's the texting line, not the
          office number customers know. */}
      <span>Text us</span>
    </a>
  );
}
