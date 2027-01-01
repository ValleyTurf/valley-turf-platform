"use server";

import { getCurrentUser } from "@/lib/currentUser";
import { getStripePayoutBreakdown, type PayoutBreakdown } from "@/lib/payoutMatches";
import { isPathAllowedForRole } from "@/lib/permissionRules";
import { getRolePermissions } from "@/lib/permissions";

export async function loadDeposit(payoutId: string): Promise<PayoutBreakdown> {
  const user = await getCurrentUser();
  if (!user || !isPathAllowedForRole("/revenue/payouts", user.role, await getRolePermissions()) || !/^po_\w+$/.test(payoutId)) {
    return { lines: [], grossAmount: 0, feeAmount: 0, error: "Couldn't load this deposit." };
  }
  return getStripePayoutBreakdown(payoutId);
}
