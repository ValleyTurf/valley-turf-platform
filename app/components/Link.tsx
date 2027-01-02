"use client";

// Use this instead of next/link (eslint enforces it). next/link loads every
// linked page in the background as soon as its link is on screen: one CRM
// page was asking for 30 to 50 others, which used up Vercel's monthly CPU
// allowance (Ryan, 2026-12-24). This one waits until the mouse rests on a
// link, so a click still feels quick.
import NextLink from "next/link";
import { useAccess } from "@/app/components/AccessProvider";
import { useEffect, useRef, useState, type ComponentProps } from "react";

const REST_MS = 80; // sweeping across a menu doesn't count

// Something that looks like a button, not a name that happens to be a link.
const BUTTON = /\b(?:border|bg-\[#174734\])(?=\s|$)/;

export default function Link(props: ComponentProps<typeof NextLink>) {
  const { canOpen } = useAccess();
  // A page their login can't open: a name stays as plain text, a button goes.
  if (typeof props.href === "string" && props.href.startsWith("/") && !canOpen(props.href)) {
    const look = typeof props.className === "string" ? props.className : "";
    if (BUTTON.test(look)) return null;
    return <span className={look.replace(/\b(?:group-)?hover:\S+|\bunderline\b/g, "")}>{props.children}</span>;
  }
  return <OpenLink {...props} />;
}

function OpenLink({ onMouseEnter, onMouseLeave, ...props }: ComponentProps<typeof NextLink>) {
  const [ready, setReady] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <NextLink
      prefetch={ready ? null : false}
      {...props}
      onMouseEnter={(event) => {
        timer.current = setTimeout(() => setReady(true), REST_MS);
        onMouseEnter?.(event);
      }}
      onMouseLeave={(event) => {
        clearTimeout(timer.current);
        onMouseLeave?.(event);
      }}
    />
  );
}
