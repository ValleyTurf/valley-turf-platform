export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

// The same list as /jobs, kept here for old links and for anyone allowed to
// see the schedule but not manage jobs.
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/currentUser";
import type { JobParams } from "@/lib/jobListView";
import { isPathAllowedForRole } from "@/lib/permissionRules";
import { getRolePermissions } from "@/lib/permissions";
import JobsPage from "../jobs/JobsPage";

export default async function Page({ searchParams }: { searchParams: Promise<JobParams> }) {
  const params = await searchParams;
  const [user, permissions] = await Promise.all([getCurrentUser(), getRolePermissions()]);
  if (user && isPathAllowedForRole("/jobs", user.role, permissions)) {
    const query = new URLSearchParams(Object.entries(params).flatMap(([name, value]) => (typeof value === "string" ? [[name, value]] : [])));
    redirect(query.size ? `/jobs?${query}` : "/jobs");
  }
  return <JobsPage base="/recurring-services" params={params} />;
}
