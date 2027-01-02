"use client";

// A card that shows what's on file, with Edit to change it. Saves only the
// fields in its own form (saveCustomerProfile).
import { useAccess } from "@/app/components/AccessProvider";
import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { buttonClass } from "@/app/components/ui";
import { saveCustomerProfile, type ProfileSection } from "./actions";

export default function EditCard({
  title,
  clientId,
  section,
  form,
  children,
}: {
  title: string;
  clientId: string;
  section: ProfileSection;
  form: ReactNode;
  children: ReactNode;
}) {
  const { can } = useAccess();
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError(null);
    startTransition(async () => {
      const result = await saveCustomerProfile(clientId, section, data);
      setError(result.error);
      if (!result.error) setEditing(false);
    });
  }

  return (
    <section className="min-w-0 rounded-2xl bg-white p-4 shadow sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{title}</h2>
        {can("customers_edit") && <button
          type="button"
          onClick={() => {
            setEditing(!editing);
            setError(null);
          }}
          className={buttonClass("secondary", "sm")}
        >
          {editing ? "Cancel" : "Edit"}
        </button>}
      </div>
      {editing ? (
        <form onSubmit={save} className="mt-3 space-y-3">
          {form}
          {error && <p className="text-sm font-semibold text-red-700">{error}</p>}
          <button type="submit" disabled={isPending} className={buttonClass("primary", "sm")}>
            {isPending ? "Saving..." : "Save"}
          </button>
        </form>
      ) : (
        <div className="mt-2">{children}</div>
      )}
    </section>
  );
}
