export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

// The same list as /invoices, kept here for old links and for anyone allowed
// to see payments but not job costing.
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/currentUser";
import { isPathAllowedForRole } from "@/lib/permissionRules";
import { getRolePermissions } from "@/lib/permissions";
import MoneyPage, { type MoneyParams } from "../invoices/MoneyPage";

export default async function TransactionsPage({ searchParams }: { searchParams: Promise<MoneyParams> }) {
  const params = await searchParams;
  const [user, permissions] = await Promise.all([getCurrentUser(), getRolePermissions()]);
  if (user && isPathAllowedForRole("/invoices", user.role, permissions)) {
    const query = new URLSearchParams(Object.entries(params).flatMap(([name, value]) => (typeof value === "string" ? [[name, value]] : [])));
    redirect(query.size ? `/invoices?${query}` : "/invoices");
  }
  return <MoneyPage base="/transactions" params={params} />;
}
