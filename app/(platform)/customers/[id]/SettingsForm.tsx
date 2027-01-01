"use client";

// Automatic messages, website photos and how they found us. Save shows up
// once something is changed.
import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { buttonClass } from "@/app/components/ui";
import { saveCustomerProfile } from "./actions";

export default function SettingsForm({
  clientId,
  automaticMessages,
  photosOk,
  source,
  children,
}: {
  clientId: string;
  automaticMessages: boolean;
  photosOk: boolean;
  source: ReactNode;
  // Under "how they found us".
  children: ReactNode;
}) {
  const [changed, setChanged] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError(null);
    startTransition(async () => {
      const result = await saveCustomerProfile(clientId, "settings", data);
      setError(result.error);
      if (!result.error) {
        setChanged(false);
        setSaved(true);
      }
    });
  }

  return (
    <form
      onSubmit={save}
      onChange={() => {
        setChanged(true);
        setSaved(false);
      }}
      className="lg:col-span-2"
    >
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-3">
          <label className="flex items-start gap-2.5">
            <input type="checkbox" name="automatic_messages" defaultChecked={automaticMessages} className="mt-1 h-4 w-4 accent-[#174734]" />
            <span>
              <b className="text-sm">Send automatic messages</b>
              <span className="block text-xs text-[#6b705c]">
                Visit reminders, receipts, late notices and review requests. An invoice you send yourself still goes out by email.
              </span>
            </span>
          </label>
          <label className="flex items-start gap-2.5">
            <input type="checkbox" name="gallery_consent" defaultChecked={photosOk} className="mt-1 h-4 w-4 accent-[#174734]" />
            <b className="text-sm">OK to use photos on the website</b>
          </label>
        </div>
        <div>
          {source}
          {children}
        </div>
      </div>
      {(changed || isPending) && (
        <button type="submit" disabled={isPending} className={`${buttonClass("primary", "sm")} mt-3`}>
          {isPending ? "Saving..." : "Save Settings"}
        </button>
      )}
      {saved && !changed && <p className="mt-3 text-sm font-semibold text-green-700">Saved</p>}
      {error && <p className="mt-2 text-sm font-semibold text-red-700">{error}</p>}
    </form>
  );
}
