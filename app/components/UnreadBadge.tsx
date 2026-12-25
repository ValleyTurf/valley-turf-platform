"use client";

// Unread message counts for the menu and the phone's app icon. The count
// arrives a moment after the page instead of holding the page up: the
// layout used to wait for it before sending anything (2026-12-25).
import { Suspense, use, useEffect } from "react";

type Props = { countPromise: Promise<number>; className: string };

function Badge({ countPromise, className }: Props) {
  const count = use(countPromise);
  if (count <= 0) return null;
  return (
    <span className={`shrink-0 rounded-full bg-[#d4af37] px-2 py-0.5 text-xs font-bold text-[#174734] ${className}`}>
      {count > 99 ? "99+" : count}
    </span>
  );
}

export default function UnreadBadge(props: Props) {
  return (
    <Suspense fallback={null}>
      <Badge {...props} />
    </Suspense>
  );
}

type BadgingNavigator = {
  setAppBadge?: (count?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
};

// Keeps the home-screen app badge in sync with the Messages inbox whenever
// a page is open ("I just read everything, clear the dot"). The other
// half, a message arriving while the app is closed, is public/sw.js's push
// handler. Browsers without badges are left alone.
function Dot({ countPromise }: { countPromise: Promise<number> }) {
  const count = use(countPromise);
  useEffect(() => {
    const nav = navigator as unknown as BadgingNavigator;
    if (typeof nav.setAppBadge !== "function") return;
    const update = count > 0 ? nav.setAppBadge(count) : nav.clearAppBadge?.();
    update?.catch((error: unknown) => console.error("Failed to update app badge:", error));
  }, [count]);
  return null;
}

export function AppIconBadge({ countPromise }: { countPromise: Promise<number> }) {
  return (
    <Suspense fallback={null}>
      <Dot countPromise={countPromise} />
    </Suspense>
  );
}
