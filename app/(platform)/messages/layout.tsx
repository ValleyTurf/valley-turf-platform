// Messages, on one screen (Ryan, 2027-01-02): calls on one line, the list on
// the left and the conversation on the right. The list stays where it is while
// conversations open beside it. On a phone it's one, then the other.
import { Suspense, type ReactNode } from "react";
import { Chevron } from "@/app/components/Cards";
import Link from "@/app/components/Link";
import { Badge, buttonClass, PageHeader } from "@/app/components/ui";
import { loadCallLog } from "@/lib/callLog";
import { countNeedingCallback } from "@/lib/callLogLogic";
import { loadInbox } from "@/lib/inbox";
import { listNewUnknownContacts } from "@/lib/unknownContacts";
import CallLogList from "./CallLogList";
import ConversationList from "./ConversationList";
import DialPad from "./DialPad";
import MessagesShell from "./MessagesShell";
import NewMessageButton from "./NewMessageButton";
import PaneSkeleton from "./PaneSkeleton";
import UnknownContactsPanel from "./UnknownContactsPanel";

export const dynamic = "force-dynamic";
// Text a Group sends right away, one person at a time.
export const maxDuration = 60;

async function Calls() {
  const calls = await loadCallLog(40);
  const waiting = countNeedingCallback(calls, new Date());
  return (
    <details className={`group rounded-2xl border bg-white shadow-sm ${waiting > 0 ? "border-[#d4af37]" : "border-[#ece8dc]"}`}>
      <summary className="flex cursor-pointer list-none items-center gap-2.5 px-4 py-2.5 text-sm [&::-webkit-details-marker]:hidden">
        <b>Calls</b>
        {waiting > 0 && <Badge tone="warn">{waiting} to call back</Badge>}
        <span className="min-w-0 flex-1 truncate text-[#6b705c]">
          {calls.length || "None"} in the last 14 days{waiting === 0 ? ", nobody to call back" : ""}
        </span>
        <Chevron className="group-open:rotate-180" />
      </summary>
      <div className="max-h-80 overflow-y-auto border-t border-[#eee9dc] px-4 pb-3">
        <CallLogList entries={calls} />
      </div>
    </details>
  );
}

async function List() {
  const [inbox, unknown] = await Promise.all([loadInbox(), listNewUnknownContacts()]);
  return (
    <ConversationList {...inbox}>
      <UnknownContactsPanel contacts={unknown.filter((contact) => contact.channel !== "call")} />
    </ConversationList>
  );
}

export default function MessagesLayout({ children }: { children: ReactNode }) {
  return (
    <MessagesShell
      top={
        <>
          <PageHeader
            title="Messages"
            actions={
              <>
                <NewMessageButton />
                <Link href="/messages/group" className={buttonClass("secondary")}>
                  Text a Group
                </Link>
                <DialPad />
              </>
            }
          />
          <Suspense fallback={<div className="h-[42px] rounded-2xl border border-[#ece8dc] bg-white" />}>
            <Calls />
          </Suspense>
        </>
      }
      list={
        <Suspense fallback={<PaneSkeleton />}>
          <List />
        </Suspense>
      }
    >
      {children}
    </MessagesShell>
  );
}
