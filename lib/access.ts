// What the signed-in person can open and see, for pages and for anything a
// button does. proxy.ts works it out (lib/accessLookup.ts) and passes it along
// with who they are, so asking costs nothing.
import "server-only";
import { headers } from "next/headers";
import { can as allows, canOpen, EVERYTHING, isAccessKey, type Access, type AccessKey } from "@/lib/accessRules";
import type { SessionUser } from "@/lib/auth";
import { getCurrentUser } from "@/lib/currentUser";

export type MyAccess = {
  user: SessionUser | null;
  access: Access;
  can: (key: AccessKey) => boolean;
  canOpen: (path: string) => boolean;
};

export async function getAccess(): Promise<MyAccess> {
  const user = await getCurrentUser();
  const listed = (await headers()).get("x-user-access") ?? "";
  const access: Access = user?.role === "admin" ? EVERYTHING : new Set(user ? listed.split(",").filter(isAccessKey) : []);
  return {
    user,
    access,
    can: (key) => user !== null && allows(access, key),
    canOpen: (path) => user !== null && canOpen(path.split("?")[0], user.role, access),
  };
}

// The signed-in person if any of these switches is on for them, or null. In
// place of getCurrentUser() in an action, its own "sign in first" answers.
export async function userWhoCan(...anyOf: AccessKey[]): Promise<SessionUser | null> {
  const { user, can } = await getAccess();
  return user && anyOf.some(can) ? user : null;
}

export async function requireCan(...anyOf: AccessKey[]): Promise<SessionUser> {
  const user = await userWhoCan(...anyOf);
  if (!user) throw new Error("Your login doesn't have access to that.");
  return user;
}
