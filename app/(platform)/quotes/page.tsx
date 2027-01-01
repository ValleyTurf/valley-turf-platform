export const dynamic = "force-dynamic";
export const revalidate = 0;

import LeadsQuotesPage, { type LeadsQuotesParams } from "../leads/LeadsQuotesPage";

export default async function Page({ searchParams }: { searchParams: Promise<LeadsQuotesParams> }) {
  return <LeadsQuotesPage params={await searchParams} />;
}
