"use client";

// Use this instead of next/link (eslint enforces it). next/link loads every
// linked page in the background as soon as its link is on screen: one CRM
// page was asking for 30 to 50 others, which used up Vercel's monthly CPU
// allowance (Ryan, 2026-12-24). This one waits until the mouse rests on a
// link, so a click still feels quick.
import NextLink from "next/link";
import { useEffect, useRef, useState, type ComponentProps } from "react";

const REST_MS = 80; // sweeping across a menu doesn't count

export default function Link({ onMouseEnter, onMouseLeave, ...props }: ComponentProps<typeof NextLink>) {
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
