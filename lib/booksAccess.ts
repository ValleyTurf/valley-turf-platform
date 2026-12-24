// Who may change the year-end books: same as the page itself (the
// financials permission).
import "server-only";
import { getCurrentUser } from "@/lib/currentUser";
import { getRolePermissions, isPathAllowedForRole } from "@/lib/permissions";

export async function requireBooks() {
  const user = await getCurrentUser();
  if (!user || !isPathAllowedForRole("/revenue/year-end", user.role, await getRolePermissions())) {
    throw new Error("You don't have access to Financials.");
  }
  return user;
}
