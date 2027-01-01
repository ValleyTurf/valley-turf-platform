export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

import type { JobParams } from "@/lib/jobListView";
import JobsPage from "./JobsPage";

export default async function Page({ searchParams }: { searchParams: Promise<JobParams> }) {
  return <JobsPage base="/jobs" params={await searchParams} />;
}
