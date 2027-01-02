"use client";

// Where the parts of Messages sit. On a phone a conversation takes the whole
// screen; on a computer the list and conversation each scroll on their own.
import { useRouter, useSelectedLayoutSegment } from "next/navigation";
import { useEffect, type ReactNode } from "react";

export const PANE = "min-w-0 flex-col overflow-hidden rounded-2xl border border-[#ece8dc] bg-white shadow-sm";
// What's above the two panes, so together they fill the screen exactly.
export const FILL = "lg:h-[calc(100dvh-13.75rem)] lg:min-h-[34rem]";

const EVERY = 2 * 60_000;

export default function MessagesShell({ top, list, children }: { top?: ReactNode; list?: ReactNode; children: ReactNode }) {
  const segment = useSelectedLayoutSegment();
  const router = useRouter();
  const open = segment !== null && !segment.startsWith("__");

  // New messages show up on their own while this is on the screen.
  useEffect(() => {
    let last = Date.now();
    const look = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < EVERY - 1000) return;
      last = Date.now();
      router.refresh();
    };
    const timer = setInterval(look, EVERY);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [router]);

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-3 py-4 text-[#174734] sm:px-6 sm:py-5">
      <div className="mx-auto max-w-[1800px] space-y-3">
        {top && <div className={`space-y-3 ${open ? "hidden lg:block" : ""}`}>{top}</div>}
        {!list ? (
          <section className={`${PANE} mx-auto flex h-[calc(100dvh-7rem)] max-w-3xl`}>{children}</section>
        ) : segment === "group" ? (
          children
        ) : (
          <div className={`grid gap-3 lg:grid-cols-[23rem_minmax(0,1fr)] xl:grid-cols-[26rem_minmax(0,1fr)] ${FILL}`}>
            <section className={`${PANE} min-h-0 ${open ? "hidden lg:flex" : "flex"}`}>{list}</section>
            <section className={`${PANE} min-h-0 ${open ? "flex" : "hidden lg:flex"}`}>{children}</section>
          </div>
        )}
      </div>
    </main>
  );
}
