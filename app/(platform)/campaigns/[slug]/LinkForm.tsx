"use client";

// The one form for a link or QR code, new or being edited.
import { useState, useTransition } from "react";
import { buttonClass } from "@/app/components/ui";
import { linkEnding } from "@/lib/linkInput";

export type LinkValues = {
  channel: "qr" | "social";
  name: string;
  // Only the older ones have a second name.
  firstName: string | null;
  slug: string;
  destination: string;
  spend: number;
  captureLeads: boolean;
};

const LABEL = "mt-2.5 block text-xs font-bold text-[#6b705c] first:mt-0";
const INPUT =
  "mt-1 block w-full rounded-lg border border-[#d9d4c6] bg-white px-3 py-2 text-sm font-normal text-[#174734] outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20";

export default function LinkForm({
  values,
  save,
  onSaved,
  onCancel,
}: {
  values: LinkValues | null;
  save: (form: FormData) => Promise<{ error: string | null; slug?: string }>;
  onSaved: (slug: string) => void;
  onCancel: () => void;
}) {
  const [slug, setSlug] = useState(values?.slug ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const moved = values !== null && linkEnding(slug) !== values.slug;

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        start(async () => {
          const result = await save(form);
          setError(result.error);
          if (!result.error && result.slug) onSaved(result.slug);
        });
      }}
      className="rounded-xl border border-[#e7e2d5] bg-[#fbfaf6] p-3.5"
    >
      <label className={LABEL}>
        Type
        <select name="channel" defaultValue={values?.channel ?? "qr"} className={INPUT}>
          <option value="qr">QR code (printed)</option>
          <option value="social">Link (social, bio, email)</option>
        </select>
      </label>
      <label className={LABEL}>
        Name
        <input name="name" required defaultValue={values?.name} placeholder="Yard signs" className={INPUT} />
      </label>
      {values?.firstName && (
        <label className={LABEL}>
          Campaign Name
          <input name="first_name" defaultValue={values.firstName} className={INPUT} />
        </label>
      )}
      <label className={LABEL}>
        Link Ending
        <input name="slug" required value={slug} onChange={(event) => setSlug(event.target.value)} placeholder="yardsigns" className={INPUT} />
        <span className={`mt-1 block font-normal ${moved ? "font-semibold text-red-700" : ""}`}>
          {moved
            ? "Anything already printed or shared with the old ending will stop working."
            : `go.valleyturfrevival.com/r/${linkEnding(slug) || "yardsigns"}`}
        </span>
      </label>
      <label className={LABEL}>
        Goes To
        <input name="destination" required defaultValue={values?.destination ?? "https://valleyturfrevival.com"} className={INPUT} />
      </label>
      {values && (
        <label className={LABEL}>
          Spent So Far ($)
          <input name="spend" type="number" min="0" step="0.01" defaultValue={values.spend} className={INPUT} />
        </label>
      )}
      <label className="mt-3 flex items-start gap-2 text-[13px] font-semibold">
        <input type="checkbox" name="capture_leads" defaultChecked={values?.captureLeads ?? false} className="mt-0.5 h-4 w-4 accent-[#174734]" />
        Ask for their name and phone first
      </label>
      {error && <p className="mt-2 text-sm font-semibold text-red-700">{error}</p>}
      <div className="mt-3 flex gap-2">
        <button type="submit" disabled={busy} className={buttonClass("primary", "sm")}>
          {busy ? "Saving..." : values ? "Save" : "Create"}
        </button>
        <button type="button" onClick={onCancel} className={buttonClass("secondary", "sm")}>
          Cancel
        </button>
      </div>
    </form>
  );
}
