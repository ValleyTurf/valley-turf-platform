"use client";

// Who on the left, what on the right. Nothing goes out until the button with
// the number of people on it is pressed, and then confirmed.
import { useState, useTransition } from "react";
import Link from "@/app/components/Link";
import { buttonClass } from "@/app/components/ui";
import { ago, countBy, dueForCheckIn, fillName, leaveOut, type GroupPerson } from "@/lib/groupTextLogic";
import { firstNameToUse } from "@/lib/greeting";
import { whenLabel } from "@/lib/sendLaterLogic";
import { shortDay } from "@/lib/shortDay";
import LaterMenu from "../LaterMenu";
import { textGroup } from "../messageActions";
import { FILL, PANE } from "../MessagesShell";
import SavedReplies, { type SavedReply } from "../SavedReplies";

type Group = { kind: "due" | "plan" | "tag" | "city"; value?: string };
const DUE: Group = { kind: "due" };
const ON_A_PLAN: Group = { kind: "plan" };
const START = "Hi {first_name}, ";

export default function GroupText({ people, savedReplies, today }: { people: GroupPerson[]; savedReplies: SavedReply[]; today: string }) {
  const inGroup = (group: Group): GroupPerson[] =>
    group.kind === "due"
      ? people.filter((person) => dueForCheckIn(person, today)).sort((a, b) => (b.lastVisit ?? "").localeCompare(a.lastVisit ?? ""))
      : group.kind === "plan"
        ? people.filter((person) => person.plan)
        : people.filter((person) => (group.kind === "tag" ? person.tags.includes(group.value ?? "") : person.city === group.value));
  const pickable = (list: GroupPerson[]) => list.filter((person) => !leaveOut(person, today)).map((person) => person.id);

  const [group, setGroup] = useState<Group>(DUE);
  // People due for a check-in start picked. Any other group is theirs to pick.
  const [picked, setPicked] = useState<Set<string>>(() => new Set(pickable(inGroup(DUE))));
  // Found by name, so they stay at the top whatever group is showing.
  const [added, setAdded] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [body, setBody] = useState(START);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const query = search.trim().toLowerCase();
  const byName = query ? people.filter((person) => person.name.toLowerCase().includes(query)).slice(0, 12) : [];
  const members = inGroup(group);
  const extra = added.flatMap((id) => people.find((person) => person.id === id) ?? []);
  const shown = query ? byName : [...extra, ...members.filter((person) => !added.includes(person.id))];
  const going = people.filter((person) => picked.has(person.id));
  const allPicked = members.length > 0 && members.every((person) => picked.has(person.id));
  const sample = going[0];
  const ready = going.length > 0 && body.trim().length > START.trim().length && !pending;
  const count = `${going.length} ${going.length === 1 ? "Person" : "People"}`;

  function show(next: Group) {
    setGroup(next);
    setSearch("");
    setPicked(new Set([...added.filter((id) => picked.has(id)), ...(next.kind === "due" ? pickable(inGroup(next)) : [])]));
  }

  function toggle(person: GroupPerson) {
    const next = new Set(picked);
    if (!next.delete(person.id)) next.add(person.id);
    setPicked(next);
    if (query && !added.includes(person.id) && !members.some((member) => member.id === person.id)) setAdded([person.id, ...added]);
  }

  function send(sendAt: string | null) {
    const when = sendAt ? whenLabel(sendAt, new Date()) : null;
    if (!window.confirm(when ? `Text ${count.toLowerCase()} ${when}?` : `Text ${count.toLowerCase()} now?`)) return;
    setError(null);
    start(async () => {
      const result = await textGroup([...picked], body, sendAt).catch(() => null);
      if (!result) return setError("Something went wrong. Check Sent Today before trying again.");
      if (result.error) return setError(result.error);
      setDone(
        when
          ? `${result.later} ${result.later === 1 ? "text goes" : "texts go"} out ${when}.`
          : [
              `${result.sent} sent.`,
              result.later > 0 && `${result.later} more will go in the next few minutes.`,
              result.failed > 0 && `${result.failed} didn't go. They're under Going Out Later.`,
            ]
              .filter(Boolean)
              .join(" "),
      );
    });
  }

  const chip = (on: boolean) =>
    `rounded-full border px-2.5 py-1 text-xs font-bold transition ${on ? "border-[#174734] bg-[#174734] text-white" : "border-[#d8d3c6] bg-white hover:border-[#174734]"}`;
  const menu = (kind: "tag" | "city", label: string, values: (person: GroupPerson) => string[]) => {
    const options = countBy(people, values);
    if (options.length === 0) return null;
    const value = (group.kind === kind && group.value) || "";
    return (
      <select
        aria-label={label}
        value={value}
        onChange={(event) => event.target.value && show({ kind, value: event.target.value })}
        className={`${chip(Boolean(value) && !query)} max-w-[10rem]`}
      >
        <option value="">{label}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.value} ({option.count})
          </option>
        ))}
      </select>
    );
  };

  if (done) {
    return (
      <section className={`${PANE} flex items-center gap-4 px-6 py-14 text-center`}>
        <p className="text-lg font-bold">{done}</p>
        <p className="text-sm text-[#6b705c]">Replies come back to each person&apos;s own conversation.</p>
        <Link href="/messages" className={buttonClass("primary")}>
          Back to Messages
        </Link>
      </section>
    );
  }

  return (
    <div className={`grid gap-3 lg:grid-cols-[23rem_minmax(0,1fr)] xl:grid-cols-[26rem_minmax(0,1fr)] ${FILL}`}>
      <section className={`${PANE} order-2 flex min-h-0 lg:order-1`}>
        <div className="space-y-2.5 border-b border-[#eee9dc] p-3">
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => show(DUE)} className={chip(group.kind === "due" && !query)}>
              Due for a Check-In <span className="font-semibold opacity-70">{inGroup(DUE).length}</span>
            </button>
            <button type="button" onClick={() => show(ON_A_PLAN)} className={chip(group.kind === "plan" && !query)}>
              On a Plan <span className="font-semibold opacity-70">{inGroup(ON_A_PLAN).length}</span>
            </button>
            {menu("tag", "By tag", (person) => person.tags)}
            {menu("city", "By city", (person) => [person.city])}
          </div>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Add someone by name..."
            aria-label="Add someone by name"
            className="w-full rounded-xl border border-[#d9d4c6] bg-white px-3.5 py-2 text-sm outline-none placeholder:text-[#8b8d82] focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
          />
        </div>
        <div className="flex items-center justify-between border-b border-[#eee9dc] bg-[#f7f6f1] px-3.5 py-1.5 text-xs font-bold">
          <span>{going.length} picked</span>
          {!query && members.length > 0 && (
            <button
              type="button"
              onClick={() =>
                setPicked(new Set([...added.filter((id) => picked.has(id)), ...(allPicked || going.length > extra.length ? [] : pickable(members))]))
              }
              className="text-[#9c7a20] hover:underline"
            >
              {allPicked || going.length > extra.length ? "Pick none" : "Pick all"}
            </button>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {shown.map((person) => {
            const reason = leaveOut(person, today);
            return (
              <label
                key={person.id}
                className="flex cursor-pointer items-center gap-3 border-b border-[#eee9dc] px-3.5 py-2 text-sm hover:bg-[#fbfaf6]"
              >
                <input
                  type="checkbox"
                  checked={picked.has(person.id)}
                  onChange={() => toggle(person)}
                  className="h-4 w-4 shrink-0 accent-[#174734]"
                />
                <span className="min-w-0 flex-1">
                  <b className="block truncate">{person.name}</b>
                  <span className="block truncate text-xs text-[#6b705c]">
                    {person.plan ? `${person.plan} plan` : person.lastVisit ? `Last cleaned ${shortDay(person.lastVisit, today)}` : "Never cleaned"}
                    {person.nextVisit && `, next visit ${shortDay(person.nextVisit, today)}`}
                  </span>
                </span>
                {reason ? (
                  <span className="shrink-0 rounded-full bg-[#f0ece2] px-2 py-0.5 text-xs font-semibold text-[#5b5f4f]">
                    {person.waiting ? reason : `texted ${shortDay(person.lastTexted, today)}`}
                  </span>
                ) : (
                  !person.plan && person.lastVisit && <span className="shrink-0 text-xs text-[#6b705c]">{ago(person.lastVisit, today)}</span>
                )}
              </label>
            );
          })}
          {shown.length === 0 && (
            <p className="px-4 py-6 text-center text-sm text-[#6b705c]">{query ? "Nobody by that name can get texts." : "Nobody here right now."}</p>
          )}
        </div>
      </section>

      <section className={`${PANE} order-1 flex min-h-0 lg:order-2`}>
        <header className="flex items-start justify-between gap-3 border-b border-[#eee9dc] px-4 py-3">
          <div>
            <h2 className="text-lg font-bold">Text a Group</h2>
            <p className="text-[13px] text-[#6b705c]">
              <b>{going.length}</b> {going.length === 1 ? "person" : "people"} picked. Each gets their own text, and replies come back to their own
              conversation.
            </p>
          </div>
          <Link href="/messages" className={buttonClass("secondary", "sm")}>
            Close
          </Link>
        </header>
        <div className="min-h-0 flex-1 px-4 py-3 lg:overflow-y-auto">
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <SavedReplies replies={savedReplies} body={body} disabled={pending} onUse={setBody} />
          </div>
          <textarea
            rows={4}
            value={body}
            disabled={pending}
            onChange={(event) => setBody(event.target.value)}
            aria-label="Message"
            className="block field-sizing-content min-h-[6.5rem] w-full resize-none rounded-xl border border-[#d8d3c6] px-3.5 py-2.5 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
          />
          <p className="mt-1 text-xs text-[#6b705c]">{"{first_name}"} fills in by itself.</p>
          {sample && body.trim() && (
            <>
              <p className="mb-1 mt-4 text-xs font-bold text-[#9c7a20]">What {firstNameToUse(sample.name) ?? sample.name} will see</p>
              <p className="w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-[#174734] px-4 py-2.5 text-sm text-white">
                {fillName(body, sample.name)}
              </p>
            </>
          )}
          <p className="mt-4 text-xs text-[#6b705c]">
            Anyone who opted out of messages isn&apos;t listed. Anyone texted in the last two weeks, or waiting on a reply, starts unchecked.
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-end gap-2 pb-2">
            {error && <p className="min-w-0 flex-1 text-sm font-semibold text-red-700">{error}</p>}
            <LaterMenu size="md" disabled={!ready} onPick={send} />
            <button type="button" disabled={!ready} onClick={() => send(null)} className={buttonClass("primary")}>
              {pending ? "Sending..." : `Text ${count}`}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
