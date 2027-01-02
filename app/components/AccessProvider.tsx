"use client";

// What the signed-in person can open, for anything in the browser: links,
// buttons and pop-ups that shouldn't show when they wouldn't work. The server
// checks all of it again (proxy.ts, lib/access.ts). Outside the staff pages
// there's no provider, and nothing is held back.
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { can as allows, canOpen, type AccessKey } from "@/lib/accessRules";
import type { Role } from "@/lib/auth";

type Value = {
  can: (key: AccessKey) => boolean;
  // A page on this site, "/customers/123?tab=visits".
  canOpen: (href: string) => boolean;
  // Any customer with Messages, or one on their own visits from My Day.
  canText: (clientId: string) => boolean;
  canCall: (clientId: string) => boolean;
};

const yes = () => true;
const EVERYONE: Value = { can: yes, canOpen: yes, canText: yes, canCall: yes };
const Access = createContext<Value>(EVERYONE);
export const useAccess = () => useContext(Access);

const CUSTOMER = /^\/customers\/([^/?#]+)/;

export default function AccessProvider({
  role,
  on,
  theirs,
  children,
}: {
  role: Role | null;
  on: AccessKey[];
  // The customers on their own visits, for a login without all of them.
  theirs: string[];
  children: ReactNode;
}) {
  const value = useMemo((): Value => {
    if (role === "admin" || role === null) return EVERYONE;
    const access = new Set(on);
    const mine = new Set(theirs);
    const can = (key: AccessKey) => allows(access, key);
    return {
      can,
      canOpen: (href) => {
        const path = href.split(/[?#]/)[0];
        if (!canOpen(path, role, access)) return false;
        const customer = path.match(CUSTOMER)?.[1];
        if (!customer || customer === "intelligence" || customer === "new" || can("customers_all")) return true;
        return mine.has(decodeURIComponent(customer));
      },
      canText: (clientId) => can("messages_send") || (can("my_day_text") && mine.has(clientId)),
      canCall: (clientId) => can("messages_send") || (can("my_day_call") && mine.has(clientId)),
    };
  }, [role, on, theirs]);

  return <Access.Provider value={value}>{children}</Access.Provider>;
}
