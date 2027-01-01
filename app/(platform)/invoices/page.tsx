export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

import MoneyPage, { type MoneyParams } from "./MoneyPage";

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<MoneyParams> }) {
  return <MoneyPage base="/invoices" params={await searchParams} />;
}
