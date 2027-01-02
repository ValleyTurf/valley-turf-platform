"use client";

// The top of a campaign, and the box with its QR code and where it goes.
// Edit opens the form in that box.
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import Link from "@/app/components/Link";
import CopyLinkButton from "@/app/components/CopyLinkButton";
import { Badge, buttonClass } from "@/app/components/ui";
import { updateLink } from "./actions";
import LinkForm, { type LinkValues } from "./LinkForm";
import RetireButton from "./RetireButton";

export default function CampaignView({ id, retired, values, children }: { id: string; retired: boolean; values: LinkValues; children: ReactNode }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const isQr = values.channel === "qr";
  const picture = `/campaigns/${encodeURIComponent(values.slug)}/qr`;

  return (
    <>
      <Link href="/revenue/marketing-return" className="text-[13px] font-bold hover:underline">
        &larr; Marketing Analytics
      </Link>
      <header className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#9c7a20]">{isQr ? "QR Code" : "Link"}</p>
          <h1 className="mt-1.5 text-3xl font-bold sm:text-4xl">
            {values.name} {retired && <Badge>Retired</Badge>}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <CopyLinkButton url={`https://go.valleyturfrevival.com/r/${values.slug}`} className={buttonClass("primary")} />
          {isQr && (
            <a href={picture} download={`${values.slug}-qr.png`} className={buttonClass("secondary")}>
              Download QR Code
            </a>
          )}
          <button type="button" onClick={() => setEditing(!editing)} aria-expanded={editing} className={buttonClass("secondary")}>
            Edit
          </button>
          <RetireButton id={id} retired={retired} className={buttonClass("secondary")} />
        </div>
      </header>

      <div className="mt-5 grid items-start gap-4 xl:grid-cols-[360px_minmax(0,1fr)]">
        <section className="min-w-0 rounded-2xl bg-white p-4 shadow sm:p-5">
          {isQr && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={picture} alt={`QR code for ${values.name}`} className="mx-auto mb-3 h-[230px] w-[230px]" />
          )}
          {editing && (
            <div className="mb-3">
              <LinkForm
                values={values}
                save={updateLink.bind(null, id)}
                onCancel={() => setEditing(false)}
                onSaved={(slug) => {
                  setEditing(false);
                  if (slug !== values.slug) router.replace(`/campaigns/${slug}`);
                }}
              />
            </div>
          )}
          <dl className="divide-y divide-[#eee9dc] text-[13px]">
            <Fact label="Link">go.valleyturfrevival.com/r/{values.slug}</Fact>
            <Fact label="Goes to">
              <a href={values.destination} target="_blank" rel="noreferrer" className="hover:underline">
                {values.destination.replace(/^https?:\/\//, "")}
              </a>
            </Fact>
            <Fact label="Asks for their name and phone first">{values.captureLeads ? "Yes" : "No"}</Fact>
            {values.firstName && values.firstName !== values.name && <Fact label="Campaign name">{values.firstName}</Fact>}
          </dl>
        </section>
        <div className="min-w-0 space-y-4">{children}</div>
      </div>
    </>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="py-2.5">
      <dt className="text-xs text-[#6b705c]">{label}</dt>
      <dd className="break-all font-bold">{children}</dd>
    </div>
  );
}
