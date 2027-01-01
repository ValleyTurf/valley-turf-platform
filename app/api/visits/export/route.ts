// CSV download for the Visits report — gated the same way the page
// itself is (the "financials" role_permissions section), matching
// app/api/transactions/export/route.ts's reasoning: this is a togglable
// section, not a hardcoded role check, so the route re-checks the same
// toggle directly.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { getRolePermissions, isPathAllowedForRole } from "@/lib/permissions";
import { rowsToCsv } from "@/lib/csv";
import { loadContacts } from "@/lib/jobList";
import { visitTime } from "@/lib/jobListLogic";
import { loadJobView } from "@/lib/jobListView";

export async function GET(request: Request) {
  const user = await getCurrentUser();

  if (!user) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const permissions = await getRolePermissions();

  if (!isPathAllowedForRole("/visits", user.role, permissions)) {
    return NextResponse.json({ error: "You don't have access to Visits." }, { status: 403 });
  }

  // The same address settings as the Jobs page, so the file has what was on
  // screen: one row per visit, or the job alone when it has none.
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const view = await loadJobView(params);
  const contacts = await loadContacts(view.lines.flatMap((line) => line.clientId ?? []));
  const clock = (value: string | null) =>
    value ? new Date(value).toLocaleTimeString("en-US", { timeZone: "America/Phoenix", hour: "numeric", minute: "2-digit" }) : "";

  const csv = rowsToCsv(
    view.lines.flatMap((line) =>
      (line.visits.length ? line.visits : [null]).map((visit) => ({
        job_number: line.number ?? "",
        date: visit?.day ?? "",
        start_time: visit && visitTime(visit) ? clock(visit.startAt) : "",
        end_time: visit && visitTime(visit) ? clock(visit.endAt) : "",
        visit_title: visit?.title ?? line.work,
        client: line.name,
        client_email: (line.clientId && contacts.get(line.clientId)?.email) || "",
        client_phone: (line.clientId && contacts.get(line.clientId)?.phone) || "",
        status: visit
          ? { completed: "Completed", late: "Not marked done", upcoming: "Upcoming" }[visit.state]
          : line.state === "unscheduled"
            ? "Not scheduled"
            : "",
        job_type: line.kind === "One-Time" ? "One Off" : "Recurring",
        how_often: line.howOften,
        price: line.price?.toFixed(2) ?? "",
      })),
    ),
  );

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="jobs-${view.startDate}-to-${view.endDate}.csv"`,
    },
  });
}
