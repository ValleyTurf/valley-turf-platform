"use client";

// Every link and QR code. Each one opens its own page, where it's managed.
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "@/app/components/Link";
import { CARD, CardRow, Chevron, Panel } from "@/app/components/Cards";
import { buttonClass } from "@/app/components/ui";
import { formatNumber } from "@/lib/format";
import { createLink } from "../../campaigns/[slug]/actions";
import LinkForm from "../../campaigns/[slug]/LinkForm";
import RetireButton from "../../campaigns/[slug]/RetireButton";

export type LinkRow = { id: string; slug: string; name: string; qr: boolean; retired: boolean; taps: number; inRange: number; last: string | null };

const taps = (n: number) => `${formatNumber(n)} ${n === 1 ? "tap" : "taps"}`;
const about = (link: LinkRow) => `${link.qr ? "QR code" : "Link"}, ${link.last ? `last tap ${link.last}` : "no taps yet"}`;

export default function LinksPanel({ links, range }: { links: LinkRow[]; range: string }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const retired = links.filter((link) => link.retired);
  const current = links.filter((link) => !link.retired);

  return (
    <Panel
      title="Links & QR Codes"
      actions={
        <button type="button" onClick={() => setAdding(!adding)} aria-expanded={adding} className={`${buttonClass("primary", "sm")} -my-1 shrink-0`}>
          + New
        </button>
      }
    >
      {adding && <LinkForm values={null} save={createLink} onCancel={() => setAdding(false)} onSaved={(slug) => router.push(`/campaigns/${slug}`)} />}

      {current.map((link) => (
        <Link key={link.id} href={`/campaigns/${link.slug}`} className={`block ${CARD}`}>
          <CardRow
            title={link.name}
            sub={about(link)}
            value={taps(link.taps)}
            note={<span className="text-[#6b705c]">{`${link.inRange > 0 ? formatNumber(link.inRange) : "none"} in ${range}`}</span>}
          />
        </Link>
      ))}
      {current.length === 0 && <p className="rounded-xl bg-[#f7f6f1] px-3 py-4 text-sm text-[#6b705c]">No links or QR codes yet.</p>}

      {retired.length > 0 && (
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-[13px] font-bold text-[#6b705c] [&::-webkit-details-marker]:hidden">
            Retired ({retired.length})
            <Chevron className="group-open:rotate-180" />
          </summary>
          <div className="space-y-2">
            {retired.map((link) => (
              <div key={link.id} className={CARD}>
                <CardRow
                  title={
                    <Link href={`/campaigns/${link.slug}`} className="hover:underline">
                      {link.name}
                    </Link>
                  }
                  sub={about(link)}
                  value={taps(link.taps)}
                  note={<RetireButton id={link.id} retired />}
                />
              </div>
            ))}
          </div>
        </details>
      )}
    </Panel>
  );
}
