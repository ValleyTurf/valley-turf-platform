"use client";

// The left half of Messages: everyone, who is waiting on us, what went out
// today and what goes out later.
import { useSearchParams, useSelectedLayoutSegment } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { MailIcon, MessageSquareIcon } from "@/app/components/icons";
import Link from "@/app/components/Link";
import type { Channel, Conversation, Inbox } from "@/lib/inbox";
import { searchMessages, type Found } from "./messageActions";

// The rest are one tap away. Hundreds of rows at once is slow on a phone.
const FIRST = 60;

type View = "all" | "needs-reply" | "sent" | "later";
const isView = (value: string | null): value is View => value === "needs-reply" || value === "sent" || value === "later";
const PILL = "rounded-full px-2 py-0.5 text-xs font-bold";

type RowProps = {
  id: string | null;
  name: string;
  text: string;
  when: string;
  channel?: Channel | null;
  pill?: ReactNode;
  on?: boolean;
  bold?: boolean;
  onOpen?: () => void;
};

function Row({ id, name, text, when, channel, pill, on, bold, onOpen }: RowProps) {
  const Icon = channel === "email" ? MailIcon : MessageSquareIcon;
  const inside = (
    <>
      <span className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-sm font-bold">{name}</span>
        <span className="shrink-0 text-xs text-[#6b705c]">{when}</span>
      </span>
      <span className="mt-0.5 flex items-center gap-1.5 text-[13px] text-[#6b705c]">
        {channel && <Icon size={13} className="shrink-0 text-[#9c7a20]" />}
        <span className={`truncate ${bold ? "font-bold text-[#174734]" : ""}`}>{text}</span>
      </span>
      {pill && <span className="mt-1.5 flex flex-wrap gap-1.5">{pill}</span>}
    </>
  );
  const look = `block border-b border-[#eee9dc] px-3.5 py-2.5 ${on ? "bg-[#eef4ee] shadow-[inset_3px_0_#174734]" : ""}`;
  if (!id) return <div className={look}>{inside}</div>;
  return (
    <Link href={`/messages/${encodeURIComponent(id)}`} onClick={onOpen} className={`${look} transition ${on ? "" : "hover:bg-[#fbfaf6]"}`}>
      {inside}
    </Link>
  );
}

const Nothing = ({ children }: { children: ReactNode }) => <p className="px-4 py-6 text-center text-sm text-[#6b705c]">{children}</p>;
const Heading = ({ children }: { children: ReactNode }) => (
  <p className="border-b border-[#eee9dc] bg-[#f7f6f1] px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.05em] text-[#9c7a20]">{children}</p>
);

export default function ConversationList({ conversations, sentToday, later, children }: Inbox & { children: ReactNode }) {
  const asked = useSearchParams().get("view");
  const segment = useSelectedLayoutSegment();
  const current = segment && decodeURIComponent(segment);
  const [view, setView] = useState<View>(isView(asked) ? asked : "all");
  const [search, setSearch] = useState("");
  const [found, setFound] = useState<{ query: string; people: Found[]; messages: Found[] } | null>(null);
  const [everyone, setEveryone] = useState(false);
  // Opened since the list was last read, so not unread anymore.
  const [opened, setOpened] = useState<Set<string>>(new Set());

  const query = search.trim();
  useEffect(() => {
    if (query.length < 3) return;
    let latest = true;
    const timer = setTimeout(async () => {
      const result = await searchMessages(query).catch(() => ({ people: [], messages: [] }));
      if (latest) setFound({ query, ...result });
    }, 300);
    return () => {
      latest = false;
      clearTimeout(timer);
    };
  }, [query]);

  const waiting = conversations.filter((row) => row.waiting).sort((a, b) => (a.waitingSince ?? "").localeCompare(b.waitingSince ?? ""));
  const unread = (row: Conversation) => (row.id === current || opened.has(`${row.id} ${row.when}`) ? 0 : row.unread);
  const unreadTotal = conversations.reduce((sum, row) => sum + unread(row), 0);
  const chips: { key: View; label: string; count: number }[] = [
    { key: "all", label: "All", count: unreadTotal },
    { key: "needs-reply", label: "Needs Reply", count: waiting.length },
    { key: "sent", label: "Sent Today", count: sentToday.length },
    { key: "later", label: "Going Out Later", count: later.length },
  ];

  const line = (row: Conversation) => (
    <Row
      key={row.id}
      id={row.id}
      name={row.name}
      text={row.preview}
      when={row.when}
      channel={row.channel}
      on={row.id === current}
      bold={unread(row) > 0}
      onOpen={() => setOpened((before) => new Set(before).add(`${row.id} ${row.when}`))}
      pill={
        (row.waiting || unread(row) > 0 || row.requests > 0) && (
          <>
            {row.waiting && <span className={`${PILL} bg-[#faf4e3] text-[#9c7a20]`}>Waiting {row.waiting}</span>}
            {row.requests > 0 && (
              <span className={`${PILL} bg-[#faf4e3] text-[#9c7a20]`}>
                {row.requests} request{row.requests === 1 ? "" : "s"}
              </span>
            )}
            {unread(row) > 0 && <span className={`${PILL} bg-[#174734] text-white`}>{unread(row)} unread</span>}
          </>
        )
      }
    />
  );

  const names = query ? conversations.filter((row) => row.name.toLowerCase().includes(query.toLowerCase())) : [];
  const result = query.length >= 3 && found?.query === query ? found : null;
  const others = result?.people.filter((person) => !names.some((row) => row.id === person.id)) ?? [];

  return (
    <>
      <div className="space-y-2.5 border-b border-[#eee9dc] p-3">
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search names and messages..."
          aria-label="Search names and messages"
          className="w-full rounded-xl border border-[#d9d4c6] bg-white px-3.5 py-2 text-sm outline-none placeholder:text-[#8b8d82] focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
        />
        <div className="flex flex-wrap gap-1.5">
          {chips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              aria-pressed={view === chip.key}
              onClick={() => {
                setView(chip.key);
                setSearch("");
              }}
              className={`rounded-full border px-2.5 py-1 text-xs font-bold transition ${
                view === chip.key && !query ? "border-[#174734] bg-[#174734] text-white" : "border-[#d8d3c6] hover:border-[#174734]"
              }`}
            >
              {chip.label}
              {chip.count > 0 && <span className="ml-1 font-semibold opacity-70">{chip.count}</span>}
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {query ? (
          <>
            {names.slice(0, FIRST).map(line)}
            {others.map((person) => (
              <Row key={person.id} {...person} on={person.id === current} />
            ))}
            {result && result.messages.length > 0 && (
              <>
                <Heading>In messages</Heading>
                {result.messages.map((message) => (
                  <Row key={message.id} {...message} on={message.id === current} />
                ))}
              </>
            )}
            {names.length + others.length + (result?.messages.length ?? 0) === 0 && (
              <Nothing>{query.length < 3 ? "Keep typing to search messages." : result ? "Nothing found." : "Searching..."}</Nothing>
            )}
          </>
        ) : view === "all" ? (
          <>
            <div className="empty:hidden">{children}</div>
            {(everyone ? conversations : conversations.slice(0, FIRST)).map(line)}
            {conversations.length === 0 && <Nothing>No messages yet.</Nothing>}
            {!everyone && conversations.length > FIRST && (
              <button type="button" onClick={() => setEveryone(true)} className="w-full py-3 text-sm font-bold text-[#9c7a20] hover:underline">
                Show all {conversations.length}
              </button>
            )}
          </>
        ) : view === "needs-reply" ? (
          waiting.length > 0 ? (
            waiting.map(line)
          ) : (
            <Nothing>Everyone has been answered.</Nothing>
          )
        ) : view === "sent" ? (
          sentToday.length > 0 ? (
            sentToday.map(({ key, ...row }) => <Row key={key} {...row} />)
          ) : (
            <Nothing>Nothing sent out yet today.</Nothing>
          )
        ) : later.length > 0 ? (
          later.map(({ key, problem, ...row }) => (
            <Row
              key={key}
              {...row}
              on={row.id === current}
              pill={problem && <span className={`${PILL} bg-red-100 text-red-800`}>On hold: {problem}</span>}
            />
          ))
        ) : (
          <Nothing>Nothing waiting to go out.</Nothing>
        )}
      </div>
    </>
  );
}
