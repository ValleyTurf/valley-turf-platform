"use client";

// The choices for "How did you hear about us?": add, rename, or turn one off.
// Turning one off only hides it from the forms; customers keep it.
import { useState, useTransition } from "react";
import { buttonClass } from "@/app/components/ui";
import { addReferralSource, renameReferralSource, setReferralSourceActive } from "./sourceActions";

type Choice = { value: string; label: string; active: boolean };

// These two open their own pickers on the customer form (who referred them,
// which QR code), so they can't be turned off. Same list as sourceActions.ts.
const ALWAYS_ON = ["referral", "qr_code"];
const FIELD =
  "min-w-0 flex-1 rounded-lg border border-[#d9d4c6] bg-white px-2.5 py-1.5 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20";

export default function EditChoices({ choices }: { choices: Choice[] }) {
  const [open, setOpen] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, go] = useTransition();

  const run = (action: () => Promise<{ error: string | null }>, onDone?: () => void) => {
    setError(null);
    go(async () => {
      const result = await action();
      if (result.error) setError(result.error);
      else onDone?.();
    });
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={buttonClass("secondary", "sm")}>
        Edit Choices
      </button>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit choices"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={(event) => event.target === event.currentTarget && setOpen(false)}
        >
          <div className="flex max-h-[85vh] w-full max-w-lg flex-col gap-3 rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold">How Did You Hear About Us?</h2>
              <button type="button" onClick={() => setOpen(false)} className="text-sm font-bold text-[#6b705c] hover:underline">
                Close
              </button>
            </div>

            <form
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                run(
                  () => addReferralSource(String(new FormData(form).get("label") ?? "")),
                  () => form.reset(),
                );
              }}
            >
              <input name="label" required placeholder="Add a choice, like a neighborhood" aria-label="New choice" className={FIELD} />
              <button type="submit" disabled={busy} className={buttonClass("primary", "sm")}>
                Add
              </button>
            </form>
            {error && <p className="text-sm font-semibold text-red-700">{error}</p>}

            <ul className="min-h-0 divide-y divide-[#eee9dc] overflow-y-auto text-sm">
              {choices.map((choice) => (
                <li key={choice.value} className="flex min-h-[44px] items-center gap-2 py-1.5 pr-1">
                  {renaming === choice.value ? (
                    <form
                      className="flex flex-1 gap-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        const label = String(new FormData(event.currentTarget).get("label") ?? "");
                        run(
                          () => renameReferralSource(choice.value, label),
                          () => setRenaming(null),
                        );
                      }}
                    >
                      <input name="label" required autoFocus defaultValue={choice.label} aria-label="Name" className={FIELD} />
                      <button type="submit" disabled={busy} className={buttonClass("primary", "sm")}>
                        Save
                      </button>
                    </form>
                  ) : (
                    <>
                      <span className={`min-w-0 flex-1 truncate ${choice.active ? "font-semibold" : "text-[#9c9887]"}`}>
                        {choice.label}
                        {!choice.active && " (off)"}
                      </span>
                      <button type="button" onClick={() => setRenaming(choice.value)} className="text-xs font-bold text-[#9c7a20] hover:underline">
                        Rename
                      </button>
                      {ALWAYS_ON.includes(choice.value) ? (
                        <span className="w-16 text-right text-xs text-[#9c9887]">Always on</span>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => run(() => setReferralSourceActive(choice.value, !choice.active))}
                          className="w-16 text-right text-xs font-bold hover:underline disabled:opacity-50"
                        >
                          {choice.active ? "Turn Off" : "Turn On"}
                        </button>
                      )}
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
