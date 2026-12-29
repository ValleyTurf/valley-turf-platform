"use client";

// Calls anyone by name or number. Type a name and pick the person, or type
// any number, saved or not. The call goes through the business number: it
// rings your cell first, then connects.
import { useEffect, useState } from "react";
import BusinessCallButton from "@/app/components/BusinessCallButton";
import { buttonClass } from "@/app/components/ui";
import { findPeopleToCall } from "@/lib/callActions";
import type { PersonToCall } from "@/lib/peopleToCall";
import { formatPhone } from "@/lib/phoneFormat";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];
const CALL = `${buttonClass("primary")} w-full`;

export default function DialPad() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [person, setPerson] = useState<PersonToCall | null>(null);
  // Kept with what was typed, so an old answer never shows under new text.
  const [found, setFound] = useState<{ query: string; people: PersonToCall[] } | null>(null);

  const query = text.trim();
  const digits = text.replace(/\D/g, "");
  const isName = /[a-z]/i.test(text);
  const fullNumber = !isName && (digits.length === 10 || (digits.length === 11 && digits.startsWith("1")));
  const searching = open && !person && query.length >= 2 && (isName || digits.length >= 3);

  useEffect(() => {
    if (!searching) return;
    let current = true;
    const timer = setTimeout(async () => {
      const people = await findPeopleToCall(query).catch(() => []);
      if (current) setFound({ query, people });
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query, searching]);

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={buttonClass("primary")}>
        Call
      </button>
    );
  }

  const people = searching && found?.query === query ? found.people : null;

  function clear() {
    setText("");
    setPerson(null);
  }

  return (
    <div className="w-full rounded-2xl border border-[#e7e2d5] bg-[#faf9f4] p-3 sm:max-w-xs">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-bold">Call someone</p>
        <button
          type="button"
          onClick={() => {
            clear();
            setOpen(false);
          }}
          aria-label="Close"
          className="rounded-lg px-2 text-lg font-bold text-[#9c7a20] hover:bg-[#f7f6f1]"
        >
          ×
        </button>
      </div>

      {person ? (
        <div className="mt-2 text-center">
          <p className="text-lg font-bold">{person.name}</p>
          <p className="text-sm text-[#6b705c]">{[formatPhone(person.phone), person.note].filter(Boolean).join(" · ")}</p>
          <div className="mt-3 [&>span]:block">
            <BusinessCallButton jobberClientId={person.clientId} contactId={person.contactId} className={CALL}>
              Call {person.name.split(" ")[0]}
            </BusinessCallButton>
          </div>
          <button type="button" onClick={clear} className="mt-2 text-xs font-semibold text-[#6b705c] hover:underline">
            Someone else
          </button>
        </div>
      ) : (
        <>
          <input
            type="text"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Name or number"
            aria-label="Name or number"
            autoComplete="off"
            autoFocus
            className="mt-2 w-full rounded-xl border border-[#d9dad2] bg-white px-3 py-2 text-center text-lg font-bold placeholder:font-normal"
          />

          {people && people.length > 0 && (
            <ul className="mt-2 max-h-72 divide-y divide-[#efebdf] overflow-y-auto rounded-xl border border-[#e7e2d5] bg-white">
              {people.map((p) => (
                <li key={`${p.clientId}-${p.contactId ?? ""}`}>
                  <button type="button" onClick={() => setPerson(p)} className="block w-full px-3 py-2 text-left hover:bg-[#f7f6f1]">
                    <span className="block text-sm font-bold">{p.name}</span>
                    <span className="block text-xs text-[#6b705c]">
                      {[formatPhone(p.phone), p.note].filter(Boolean).join(" · ")}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {isName && people?.length === 0 && (
            <p className="mt-2 text-center text-sm text-[#6b705c]">Nobody by that name has a phone number.</p>
          )}

          {!isName && (
            <>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {KEYS.map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setText((prev) => prev + key)}
                    className="rounded-xl bg-[#f7f6f1] py-2.5 text-lg font-bold transition hover:bg-[#efebdf]"
                  >
                    {key}
                  </button>
                ))}
              </div>

              <div className="mt-2 flex items-start gap-2">
                <button
                  type="button"
                  onClick={() => setText((prev) => prev.slice(0, -1))}
                  className={buttonClass("secondary")}
                  aria-label="Delete last digit"
                >
                  Delete
                </button>
                <div className="flex-1 text-center [&>span]:block">
                  <BusinessCallButton phone={text} className={CALL}>
                    Call {fullNumber ? formatPhone(text) : ""}
                  </BusinessCallButton>
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
