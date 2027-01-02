"use client";

// Every switch in the order of the sidebar, a column for each role and for
// anyone who is different, and what that person would see.
import { Fragment, useState, useTransition } from "react";
import { Chevron } from "@/app/components/Cards";
import { buttonClass, PageHeader } from "@/app/components/ui";
import { can, isAccessKey, SWITCHES, type AccessKey, type Switch, type SwitchGroup } from "@/lib/accessRules";
import { savePermissions } from "./actions";

export type ColumnInfo = { who: string; name: string; note: string | null; on: string[] };
type Column = Omit<ColumnInfo, "on"> & { on: Set<AccessKey> };
const GROUPS: readonly SwitchGroup[] = SWITCHES;

function Toggle({ label, on, small, disabled, onChange }: { label: string; on: boolean; small?: boolean; disabled?: boolean; onChange: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={`relative inline-block shrink-0 rounded-full align-middle transition disabled:opacity-35 ${small ? "h-[18px] w-8" : "h-[22px] w-[38px]"} ${on ? "bg-[#174734]" : "bg-[#d8d3c6]"}`}
    >
      <span
        className={`absolute top-[3px] rounded-full bg-white transition-all ${small ? "h-3 w-3" : "h-4 w-4"} ${on ? (small ? "left-[17px]" : "left-[19px]") : "left-[3px]"}`}
      />
    </button>
  );
}

export default function PermissionsForm({
  columns: given,
  people,
  suggested,
  ready,
}: {
  columns: ColumnInfo[];
  people: { who: string; name: string; role: "manager" | "staff" }[];
  suggested: Record<"manager" | "staff", AccessKey[]>;
  // False until migration 184 has been run.
  ready: boolean;
}) {
  const [columns, setColumns] = useState<Column[]>(() => given.map((column) => ({ ...column, on: new Set(column.on.filter(isAccessKey)) })));
  const [looking, setLooking] = useState("staff");
  const [changed, setChanged] = useState(false);
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const [pending, start] = useTransition();

  const change = (who: string, next: (on: Set<AccessKey>) => Iterable<AccessKey>) => {
    setColumns((before) => before.map((column) => (column.who === who ? { ...column, on: new Set(next(column.on)) } : column)));
    setLooking(who);
    setChanged(true);
    setNote(null);
  };
  const flip = (who: string, key: AccessKey) => change(who, (on) => (on.has(key) ? [...on].filter((each) => each !== key) : [...on, key]));
  const others = people.filter((person) => !columns.some((column) => column.who === person.who));

  function save() {
    start(async () => {
      const { error } = await savePermissions(columns.map((column) => ({ who: column.who, on: [...column.on] })));
      setNote(error ? { text: error, bad: true } : { text: "Saved. It takes effect the next time they open a page.", bad: false });
      if (!error) setChanged(false);
    });
  }

  const row = (info: Switch, page: Switch | null) => {
    const key = info.key as AccessKey;
    return (
      <tr key={key} className={page ? "" : "border-t border-[#eee9dc]"}>
        <th scope="row" className={`text-left text-sm ${page ? "py-1.5 pl-7 font-normal text-[#4b5043] sm:pl-9" : "py-2 pl-3 font-bold sm:pl-4"}`}>
          {info.label}
        </th>
        {columns.map((column) => (
          <td key={column.who} className="px-1 text-center">
            {info.always ? (
              <span className="text-xs text-[#6b705c]">Always</span>
            ) : (
              <Toggle
                label={`${column.name}: ${info.label}`}
                on={column.on.has(key)}
                small={page !== null}
                disabled={page !== null && !can(column.on, page.key as AccessKey)}
                onChange={() => flip(column.who, key)}
              />
            )}
          </td>
        ))}
      </tr>
    );
  };

  const shown = columns.find((column) => column.who === looking) ?? columns[1];

  return (
    <>
      <PageHeader
        kicker="Settings"
        title="Permissions"
        actions={
          <>
            {others.length > 0 && (
              <details className="group relative">
                <summary className={`${buttonClass("secondary")} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
                  Different for One Person <Chevron className="group-open:rotate-180" />
                </summary>
                <div className="absolute right-0 top-full z-20 mt-1.5 min-w-48 overflow-hidden rounded-xl border border-[#d9d4c6] bg-white shadow-xl">
                  {others.map((person) => (
                    <button
                      key={person.who}
                      type="button"
                      onClick={(event) => {
                        event.currentTarget.closest("details")?.removeAttribute("open");
                        const role = columns.find((column) => column.who === person.role);
                        setColumns([...columns, { who: person.who, name: person.name, note: null, on: new Set(role?.on) }]);
                        setLooking(person.who);
                        setChanged(true);
                        setNote(null);
                      }}
                      className="block w-full border-b border-[#eee9dc] px-4 py-2.5 text-left text-sm last:border-b-0 hover:bg-[#fbfaf6]"
                    >
                      {person.name}
                    </button>
                  ))}
                </div>
              </details>
            )}
            <button type="button" disabled={pending || !changed || !ready} onClick={save} className={buttonClass("primary")}>
              {pending ? "Saving..." : "Save"}
            </button>
          </>
        }
      />

      {!ready && (
        <p className="rounded-xl bg-[#faf4e3] px-4 py-3 text-sm font-semibold text-[#9c7a20]">Run migration 184 in Supabase to save changes here.</p>
      )}
      {note && (
        <p className={`rounded-xl px-4 py-3 text-sm font-semibold ${note.bad ? "bg-red-50 text-red-700" : "bg-[#eef4ee] text-[#174734]"}`}>
          {note.text}
        </p>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="rounded-2xl border border-[#ece8dc] bg-white shadow-sm">
          <table className="w-full">
            <thead>
              <tr className="sticky top-[66px] z-10 bg-[#f7f6f1]">
                <th className="rounded-tl-2xl py-2.5 pl-3 text-left text-xs font-semibold text-[#6b705c] sm:pl-4">Admins always see everything.</th>
                {columns.map((column, i) => (
                  <th key={column.who} className={`w-[4.5rem] px-1 py-2.5 sm:w-24 ${i === columns.length - 1 ? "rounded-tr-2xl" : ""}`}>
                    <span className="block text-sm font-bold">{column.name}</span>
                    {column.note === null ? (
                      <button
                        type="button"
                        onClick={() => {
                          setColumns(columns.filter((each) => each.who !== column.who));
                          setLooking("staff");
                          setChanged(true);
                          setNote(null);
                        }}
                        className="text-xs font-semibold text-[#8a6a14] underline"
                      >
                        Remove
                      </button>
                    ) : (
                      <>
                        <span className="block text-xs font-normal text-[#6b705c]">{column.note}</span>
                        <button
                          type="button"
                          onClick={() => change(column.who, () => suggested[column.who as "manager" | "staff"])}
                          className="text-xs font-semibold text-[#8a6a14] underline"
                        >
                          Suggested
                        </button>
                      </>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {GROUPS.map((group) => (
                <Fragment key={group.title}>
                  <tr className="border-t border-[#eee9dc] bg-[#fbfaf6]">
                    <th
                      colSpan={columns.length + 1}
                      className="px-3 pb-1.5 pt-2.5 text-left text-[11px] font-bold uppercase tracking-[0.06em] text-[#9c7a20] sm:px-4"
                    >
                      {group.title}
                    </th>
                  </tr>
                  {group.switches.map((page) => (
                    <Fragment key={page.key}>
                      {row(page, null)}
                      {page.under?.map((info) => row(info, page))}
                    </Fragment>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </section>

        <WhatTheySee columns={columns} shown={shown} onPick={setLooking} />
      </div>
    </>
  );
}

// Their menu, and a made-up visit the way it would look on their My Day.
function WhatTheySee({ columns, shown, onPick }: { columns: Column[]; shown: Column; onPick: (who: string) => void }) {
  const sees = (key: AccessKey) => can(shown.on, key);
  const line = (name: string, value: string) => (
    <p className="flex justify-between gap-3 border-t border-[#eee9dc] py-1.5">
      {name} <b>{value}</b>
    </p>
  );
  const heading = "text-xs font-bold text-[#9c7a20]";

  return (
    <section className="rounded-2xl border border-[#ece8dc] bg-white shadow-sm xl:sticky xl:top-[78px]">
      <div className="border-b border-[#eee9dc] px-4 py-3">
        <h2 className="font-bold">What They See</h2>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {columns.map((column) => (
            <button
              key={column.who}
              type="button"
              aria-pressed={column.who === shown.who}
              onClick={() => onPick(column.who)}
              className={`rounded-full border px-3 py-1 text-xs font-bold transition ${column.who === shown.who ? "border-[#174734] bg-[#174734] text-white" : "border-[#d8d3c6] hover:border-[#174734]"}`}
            >
              {column.name}
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-2 p-4 text-sm">
        <h3 className={heading}>Their menu</h3>
        <div className="columns-2 gap-4 rounded-xl bg-[#174734] p-3.5 text-[13px] text-white">
          {GROUPS.slice(1).map((group) => {
            const items = group.switches.filter((page) => page.menu && sees(page.key as AccessKey));
            return items.length === 0 ? null : (
              <div key={group.title} className="mb-2 break-inside-avoid">
                {group !== GROUPS[1] && <p className="text-[10.5px] font-bold uppercase tracking-wider text-white/70">{group.title}</p>}
                {items.map((page) => (
                  <p key={page.key} className="py-0.5">
                    {page.menu}
                  </p>
                ))}
              </div>
            );
          })}
        </div>
        <h3 className={`${heading} pt-2`}>A visit on their My Day</h3>
        <div className="rounded-xl border border-[#e4dfd1] p-3.5">
          <p className="text-[15px] font-bold">Jamie Sample</p>
          <p className="text-[#6b705c]">
            Quarterly Full Cleaning, 9:00 AM
            <br />
            123 Example St, Gilbert. Gate code 0000
          </p>
          {sees("show_contact") && <p className="mt-1">(480) 555-0100</p>}
          <div className="my-2.5 flex gap-1.5 text-center text-[12.5px] font-bold">
            <span className="flex-1 rounded-lg bg-[#174734] px-1 py-1.5 text-white">On My Way</span>
            {sees("my_day_text") && <span className="flex-1 rounded-lg border border-[#174734] px-1 py-1.5">Message</span>}
            {sees("my_day_call") && <span className="flex-1 rounded-lg border border-[#174734] px-1 py-1.5">Call</span>}
          </div>
          {sees("show_prices") && line("Price", "$225.00")}
          {sees("show_billing") && line("Balance", "$0.00")}
          {sees("show_costs") && line("Profit", "$141.00")}
          {sees("show_past") && (
            <>
              <p className={`${heading} mt-2 pb-1`}>Past visits</p>
              {line("Oct 3", "Full Cleaning")}
              <p className="pb-1.5 text-[#6b705c]">Two dogs. Left side needs extra infill. 4 photos</p>
              {line("Jul 1", "Full Cleaning")}
              <p className="text-[#6b705c]">Seam loose by the patio. 2 photos</p>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
