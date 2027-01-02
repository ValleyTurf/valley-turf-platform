// Messages, on one screen (Ryan, 2027-01-02): calls on one line, the list on
// the left and the conversation on the right. The list stays where it is while
// conversations open beside it. On a phone it's one, then the other.
import { Suspense, type ReactNode } from "react";
import { Chevron } from "@/app/components/Cards";
import Link from "@/app/components/Link";
import { Badge, buttonClass, PageHeader } from "@/app/components/ui";
import { getAccess } from "@/lib/access";
import { loadCallLog } from "@/lib/callLog";
import { countNeedingCallback } from "@/lib/callLogLogic";
import { loadInbox } from "@/lib/inbox";
import { isLeftOut } from "@/lib/moneyMessages";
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

// For a login without prices or invoices.
const ABOUT_MONEY = "About an invoice or price";

async function Calls() {
  const [log, { can }] = await Promise.all([loadCallLog(40), getAccess()]);
  const calls = can("show_contact") ? log : log.map((call) => (call.jobberClientId ? { ...call, phone: null } : call));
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
  const [inbox, unknown, { can }] = await Promise.all([loadInbox(), listNewUnknownContacts(), getAccess()]);
  return (
    <ConversationList
      conversations={inbox.conversations.map((row) => (isLeftOut(can, row.preview) ? { ...row, preview: ABOUT_MONEY } : row))}
      sentToday={inbox.sentToday.filter((row) => !isLeftOut(can, row.text))}
      later={inbox.later.filter((row) => !isLeftOut(can, row.text))}
    >
      <UnknownContactsPanel contacts={unknown.filter((contact) => contact.channel !== "call")} />
    </ConversationList>
  );
}

export default async function MessagesLayout({ children }: { children: ReactNode }) {
  const { can } = await getAccess();
  // From My Day, without Messages: that one conversation and nothing else.
  if (!can("messages")) return <MessagesShell>{children}</MessagesShell>;

  return (
    <MessagesShell
      top={
        <>
          <PageHeader
            title="Messages"
            actions={
              <>
                {can("messages_send") && <NewMessageButton />}
                <Link href="/messages/group" className={buttonClass("secondary")}>
                  Text a Group
                </Link>
                {can("messages_send") && <DialPad />}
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
