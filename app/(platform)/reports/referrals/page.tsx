// Part of Marketing Analytics now. Kept for old links.
import { redirect } from "next/navigation";

type Params = Promise<Record<string, string | string[] | undefined>>;

export default async function MovedPage({ searchParams }: { searchParams: Params }) {
  const query = new URLSearchParams(Object.entries(await searchParams).flatMap(([name, value]) => (typeof value === "string" ? [[name, value]] : [])));
  redirect(query.size ? `/revenue/marketing-return?${query}` : "/revenue/marketing-return");
}
