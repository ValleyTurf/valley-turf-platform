"use client";

// Opens this customer's conversation, so the text goes out from the business
// number, not the phone's own Messages app. Works for a customer on their own
// visits even when Messages is off for them.
import { useAccess } from "@/app/components/AccessProvider";
import Link from "@/app/components/Link";

export default function MessageButton({ clientId, className }: { clientId: string; className?: string }) {
  if (!useAccess().canText(clientId)) return null;
  return (
    <Link
      href={`/messages/${encodeURIComponent(clientId)}`}
      className={className ?? "flex-1 rounded-xl bg-[#174734] px-4 py-2.5 text-center text-sm font-bold text-white transition hover:bg-[#226246]"}
    >
      Message
    </Link>
  );
}
