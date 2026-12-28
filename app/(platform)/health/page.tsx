export const dynamic = "force-dynamic";
export const revalidate = 0;

import Link from "@/app/components/Link";
import { supabaseServer } from "@/lib/supabase-server";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { listRecentPageErrors } from "@/lib/pageErrors";
import { evaluateAllJobs } from "@/lib/cronWatch";
import { checkPhoneLine } from "@/lib/phoneLineHealth";

type CheckStatus = "pass" | "warn" | "fail";

type Check = {
  name: string;
  status: CheckStatus;
  detail: string;
  hint?: string;
};

function statusMeta(status: CheckStatus): {
  label: string;
  icon: string;
  classes: string;
} {
  if (status === "pass") {
    return {
      label: "Pass",
      icon: "✅",
      classes: "bg-green-50 text-green-800 border-green-200",
    };
  }

  if (status === "warn") {
    return {
      label: "Warning",
      icon: "⚠️",
      classes: "bg-amber-50 text-amber-800 border-amber-200",
    };
  }

  return {
    label: "Fail",
    icon: "❌",
    classes: "bg-red-50 text-red-800 border-red-200",
  };
}

function formatPercent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

async function checkInvoiceSubjects(): Promise<Check> {
  const { count: total } = await supabaseServer
    .from("jobber_invoices")
    .select("*", { count: "exact", head: true });

  const { count: hasSubject } = await supabaseServer
    .from("jobber_invoices")
    .select("*", { count: "exact", head: true })
    .not("subject", "is", null);

  const totalCount = total ?? 0;
  const subjectCount = hasSubject ?? 0;
  const nullRate = totalCount > 0 ? 1 - subjectCount / totalCount : 0;

  if (totalCount === 0) {
    return {
      name: "Invoice subjects populated",
      status: "warn",
      detail: "No invoices found in jobber_invoices.",
    };
  }

  if (nullRate > 0.05) {
    return {
      name: "Invoice subjects populated",
      status: "fail",
      detail: `${formatPercent(nullRate)} of invoices are missing a subject (${
        totalCount - subjectCount
      } of ${totalCount}).`,
      hint: "Something may have stopped saving the subject when an invoice is created.",
    };
  }

  return {
    name: "Invoice subjects populated",
    status: "pass",
    detail: `${subjectCount} of ${totalCount} invoices have a subject (${formatPercent(
      1 - nullRate
    )}).`,
  };
}

async function checkJobStatusValues(): Promise<Check> {
  // The app only sets upcoming and archived. The others came over from
  // Jobber on older jobs and are fine to leave.
  const KNOWN_STATUSES = [
    "archived",
    "upcoming",
    "requires_invoicing",
    "action_required",
    "today",
    "late",
    "active",
    "on_hold",
    "unscheduled",
    "ending_within_30_days",
    "expiring_within_30_days",
  ];

  const { data, error } = await fetchAllRows<{ job_status: string }>((from, to) =>
    supabaseServer.from("jobber_jobs").select("job_status").order("jobber_job_id").range(from, to)
  );

  if (error) {
    return {
      name: "Job status values",
      status: "fail",
      detail: `Query failed: ${error.message}`,
    };
  }

  const rows = data ?? [];
  const total = rows.length;
  const nullCount = rows.filter((row) => !row.job_status).length;
  const unknownStatuses = new Set(
    rows
      .map((row) => row.job_status)
      .filter(
        (status): status is string =>
          Boolean(status) && !KNOWN_STATUSES.includes(status)
      )
  );

  if (total === 0) {
    return {
      name: "Job status values",
      status: "warn",
      detail: "No rows found in jobber_jobs.",
    };
  }

  if (nullCount > 0 || unknownStatuses.size > 0) {
    const parts: string[] = [];
    if (nullCount > 0) parts.push(`${nullCount} jobs with no status`);
    if (unknownStatuses.size > 0)
      parts.push(`unexpected values: ${Array.from(unknownStatuses).join(", ")}`);

    return {
      name: "Job status values",
      status: "warn",
      detail: parts.join("; "),
      hint: "The app should only save upcoming and archived. Ask for a look at what started saving this one.",
    };
  }

  return {
    name: "Job status values",
    status: "pass",
    detail: `All ${total} jobs have a recognized status.`,
  };
}

async function checkMaterialCostSnapshots(): Promise<Check> {
  const { count: total } = await supabaseServer
    .from("visit_material_usage")
    .select("*", { count: "exact", head: true });

  const { count: hasCost } = await supabaseServer
    .from("visit_material_usage")
    .select("*", { count: "exact", head: true })
    .not("unit_cost_at_time", "is", null);

  const totalCount = total ?? 0;
  const costCount = hasCost ?? 0;

  if (totalCount === 0) {
    return {
      name: "Material usage cost snapshots",
      status: "warn",
      detail: "No material usage logged yet — nothing to check.",
    };
  }

  if (costCount < totalCount) {
    return {
      name: "Material usage cost snapshots",
      status: "fail",
      detail: `${totalCount - costCount} of ${totalCount} usage entries are missing a price snapshot.`,
      hint: "Open those visits on Log Job Costs and save them again.",
    };
  }

  return {
    name: "Material usage cost snapshots",
    status: "pass",
    detail: `All ${totalCount} usage entries have a saved price.`,
  };
}

async function checkCustomerIdIntegrity(): Promise<Check> {
  const { data, error } = await fetchAllRows<{ jobber_client_id: string | null }>((from, to) =>
    supabaseServer.from("customers").select("jobber_client_id").order("id").range(from, to)
  );

  if (error) {
    return {
      name: "Customer ID integrity",
      status: "fail",
      detail: `Query failed: ${error.message}`,
    };
  }

  const rows = data ?? [];
  const total = rows.length;
  const nullCount = rows.filter((row) => !row.jobber_client_id).length;
  const distinctCount = new Set(
    rows.map((row) => row.jobber_client_id).filter(Boolean)
  ).size;
  const nonNullCount = total - nullCount;

  if (nullCount > 0) {
    return {
      name: "Customer ID integrity",
      status: "fail",
      detail: `${nullCount} customer rows have no jobber_client_id.`,
    };
  }

  if (distinctCount < nonNullCount) {
    return {
      name: "Customer ID integrity",
      status: "fail",
      detail: `${nonNullCount - distinctCount} duplicate jobber_client_id values found.`,
    };
  }

  return {
    name: "Customer ID integrity",
    status: "pass",
    detail: `${total} customers, all with unique IDs.`,
  };
}

async function checkInvoiceCountConsistency(): Promise<Check> {
  const { count: rawInvoices } = await supabaseServer
    .from("jobber_invoices")
    .select("*", { count: "exact", head: true });

  const { data: financialsData, error } = await fetchAllRows<{ invoice_count: number | null }>((from, to) =>
    supabaseServer.from("customer_financials").select("invoice_count").order("jobber_client_id").range(from, to)
  );

  if (error) {
    return {
      name: "Invoice count consistency",
      status: "fail",
      detail: `Query failed: ${error.message}`,
    };
  }

  const summedInvoices = (financialsData ?? []).reduce(
    (sum, row) => sum + Number(row.invoice_count ?? 0),
    0
  );

  const rawCount = rawInvoices ?? 0;

  if (rawCount === 0) {
    return {
      name: "Invoice count consistency",
      status: "warn",
      detail: "No invoices found in jobber_invoices.",
    };
  }

  const diff = Math.abs(rawCount - summedInvoices);
  const diffRate = diff / rawCount;

  if (diffRate > 0.1) {
    return {
      name: "Invoice count consistency",
      status: "warn",
      detail: `jobber_invoices has ${rawCount} rows, but customer_financials sums to ${summedInvoices} (${formatPercent(
        diffRate
      )} difference).`,
      hint: "A meaningful gap can mean invoices without a matched customer, or a view that's out of date.",
    };
  }

  return {
    name: "Invoice count consistency",
    status: "pass",
    detail: `jobber_invoices (${rawCount}) and customer_financials (${summedInvoices}) are consistent.`,
  };
}

async function checkOverheadCostsExist(): Promise<Check> {
  const { count } = await supabaseServer
    .from("overhead_costs")
    .select("*", { count: "exact", head: true });

  const total = count ?? 0;

  if (total === 0) {
    return {
      name: "Overhead costs configured",
      status: "fail",
      detail: "No rows in overhead_costs — overhead-per-job will show as unavailable.",
      hint: "Add costs at /costs.",
    };
  }

  return {
    name: "Overhead costs configured",
    status: "pass",
    detail: `${total} overhead cost${total === 1 ? "" : "s"} configured.`,
  };
}

async function checkMaterialsExist(): Promise<Check> {
  const { data, error } = await supabaseServer.from("materials").select("name");

  if (error) {
    return {
      name: "Materials configured",
      status: "fail",
      detail: `Query failed: ${error.message}`,
    };
  }

  const names = (data ?? []).map((row) => row.name as string);

  if (names.length === 0) {
    return {
      name: "Materials configured",
      status: "warn",
      detail: "No materials defined yet.",
      hint: "Add materials at /materials.",
    };
  }

  return {
    name: "Materials configured",
    status: "pass",
    detail: `${names.length} material${names.length === 1 ? "" : "s"} defined: ${names.join(", ")}.`,
  };
}

// Pages/actions that threw in the last 7 days (lib/pageErrors.ts). A
// warning rather than a fail -- one crash a week ago isn't an outage,
// but it should be visible somewhere other than a customer's or a crew
// member's screen.
async function checkPageErrors(): Promise<Check> {
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const errors = await listRecentPageErrors(since);

  if (errors.length === 0) {
    return {
      name: "Page crashes (last 7 days)",
      status: "pass",
      detail: "No pages or actions have crashed.",
    };
  }

  const latest = errors[0];
  const paths = Array.from(new Set(errors.map((e) => e.path ?? "unknown page")));

  return {
    name: "Page crashes (last 7 days)",
    status: "warn",
    detail: `${errors.length} crash${errors.length === 1 ? "" : "es"} on ${paths
      .slice(0, 4)
      .join(", ")}${paths.length > 4 ? ` and ${paths.length - 4} more` : ""}. Most recent: ${
      latest.path ?? "unknown page"
    } -- ${latest.message ?? "no message recorded"}`,
    hint: "Full list under Audit Log. Each entry has the error code shown on the crash screen.",
  };
}

// Every scheduled job, judged against how often vercel.json says it should
// run (lib/cronWatch.ts). The daily watchdog alerts on the same verdicts.
async function checkScheduledJobs(): Promise<Check> {
  let reports;

  try {
    reports = await evaluateAllJobs();
  } catch (error) {
    return {
      name: "Scheduled jobs",
      status: "warn",
      detail: `Couldn't read job history: ${error instanceof Error ? error.message : "unknown error"}`,
    };
  }

  const problems = reports.filter((r) => ["late", "failed", "stuck"].includes(r.evaluation.state));
  const notRunYet = reports.filter((r) => r.evaluation.state === "never");

  if (problems.length > 0) {
    return {
      name: "Scheduled jobs",
      status: "fail",
      detail: problems.map((r) => `${r.job.label}: ${r.evaluation.detail}`).join(" "),
      hint: "You are also alerted by push and email. Check the job's cron in Vercel and the audit log for the error.",
    };
  }

  if (notRunYet.length > 0) {
    return {
      name: "Scheduled jobs",
      status: "warn",
      detail: `${notRunYet.map((r) => r.job.label).join(", ")} ${notRunYet.length === 1 ? "has" : "have"} not run yet. All others ran on time.`,
      hint: "Normal right after a new job is added. It clears after the job's first run.",
    };
  }

  return {
    name: "Scheduled jobs",
    status: "pass",
    detail: `All ${reports.length} scheduled jobs ran on time.`,
  };
}

// The business phone number: Twilio is pointed at the CRM for calls, the
// balance is healthy, and calls are not set to loop back to the number
// itself (lib/phoneLineHealth.ts).
async function checkBusinessPhoneLine(): Promise<Check> {
  let findings;

  try {
    findings = await checkPhoneLine();
  } catch (error) {
    return {
      name: "Business phone line",
      status: "warn",
      detail: `Couldn't check the phone line: ${error instanceof Error ? error.message : "unknown error"}`,
    };
  }

  const fails = findings.filter((f) => f.severity === "fail");
  const warns = findings.filter((f) => f.severity === "warn");

  if (fails.length > 0) {
    return {
      name: "Business phone line",
      status: "fail",
      detail: [...fails, ...warns].map((f) => f.message).join(" "),
      hint: "Calls to the business number or texts from it may not be working. Fix in the Twilio console (Phone Numbers > the number > Configure) or in Vercel settings.",
    };
  }

  if (warns.length > 0) {
    return {
      name: "Business phone line",
      status: "warn",
      detail: warns.map((f) => f.message).join(" "),
    };
  }

  return {
    name: "Business phone line",
    status: "pass",
    detail: "Calls are pointed at the CRM, the number can make and receive calls, and the Twilio balance is healthy.",
  };
}

async function checkWeeklyBackup(): Promise<Check> {
  const { data, error } = await supabaseServer
    .from("jobber_sync_runs")
    .select("status, completed_at, started_at, metadata, error_message")
    .eq("sync_type", "weekly-backup")
    .order("started_at", { ascending: false })
    .limit(1);

  if (error) {
    return {
      name: "Weekly backup",
      status: "warn",
      detail: `Couldn't read backup history: ${error.message}`,
    };
  }

  const run = data?.[0];

  if (!run) {
    return {
      name: "Weekly backup",
      status: "warn",
      detail: "No automatic backup has run yet. The first one runs Sunday morning.",
      hint: "Make sure migration 112 (backups bucket) has been run, and download one by hand from Settings in the meantime.",
    };
  }

  if (run.status === "failed") {
    return {
      name: "Weekly backup",
      status: "fail",
      detail: "The last automatic backup failed.",
      hint: run.error_message ?? undefined,
    };
  }

  const finished = run.completed_at ?? run.started_at;
  const daysAgo = (Date.now() - new Date(finished).getTime()) / 86400000;

  if (daysAgo > 9) {
    return {
      name: "Weekly backup",
      status: "warn",
      detail: `The last backup was ${Math.floor(daysAgo)} days ago.`,
      hint: "Backups should run every Sunday. Check the weekly-backup cron in Vercel.",
    };
  }

  const meta = (run.metadata ?? {}) as { failedTables?: string[]; driveError?: string | null };

  if ((meta.failedTables ?? []).length > 0) {
    return {
      name: "Weekly backup",
      status: "warn",
      detail: `Last backup was missing ${meta.failedTables!.length} table(s): ${meta.failedTables!.join(", ")}.`,
      hint: "The backup email lists them too. Usually a table was renamed or removed.",
    };
  }

  if (meta.driveError) {
    return {
      name: "Weekly backup",
      status: "warn",
      detail: `The backup was saved, but the Google Drive copy failed: ${meta.driveError}`,
      hint: "Settings > Data Backup has the Google Drive connection.",
    };
  }

  return {
    name: "Weekly backup",
    status: "pass",
    detail: `Last backup finished ${daysAgo < 1 ? "today" : `${Math.floor(daysAgo)} day(s) ago`}, all tables saved.`,
  };
}

export default async function HealthPage() {
  const checks = await Promise.all([
    checkInvoiceSubjects(),
    checkJobStatusValues(),
    checkMaterialCostSnapshots(),
    checkCustomerIdIntegrity(),
    checkInvoiceCountConsistency(),
    checkOverheadCostsExist(),
    checkMaterialsExist(),
    checkWeeklyBackup(),
    checkScheduledJobs(),
    checkBusinessPhoneLine(),
    checkPageErrors(),
  ]);

  const failCount = checks.filter((c) => c.status === "fail").length;
  const warnCount = checks.filter((c) => c.status === "warn").length;
  const passCount = checks.filter((c) => c.status === "pass").length;

  const overallStatus: CheckStatus =
    failCount > 0 ? "fail" : warnCount > 0 ? "warn" : "pass";
  const overallMeta = statusMeta(overallStatus);

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-[1800px]">
        <header className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#9c7a20]">
              Operations
            </p>

            <h1 className="mt-2 text-3xl font-bold sm:text-4xl">System Health</h1>
          </div>

          <Link
            href="/revenue"
            className="rounded-xl bg-[#174734] px-5 py-3 text-center text-sm font-bold text-white transition hover:bg-[#226246]"
          >
            Back to Financial Dashboard
          </Link>
        </header>

        <section
          className={`mt-4 rounded-2xl border p-4 shadow-sm ${overallMeta.classes}`}
        >
          <div className="flex items-center gap-3">
            <span className="text-2xl">{overallMeta.icon}</span>
            <div>
              <p className="font-bold">
                {failCount > 0
                  ? "Attention needed"
                  : warnCount > 0
                    ? "Mostly healthy, a few things to review"
                    : "Everything looks healthy"}
              </p>
              <p className="text-sm">
                {passCount} passed, {warnCount} warning
                {warnCount === 1 ? "" : "s"}, {failCount} failed.
              </p>
            </div>
          </div>
        </section>

        <section className="mt-4 grid gap-2 lg:grid-cols-2 min-[106rem]:grid-cols-3">
          {checks.map((check) => {
            const meta = statusMeta(check.status);

            return (
              <div
                key={check.name}
                className={`rounded-xl border bg-white px-4 py-3 shadow-sm ${
                  check.status === "pass"
                    ? "border-[#e7e2d5]"
                    : meta.classes.split(" ").find((c) => c.startsWith("border-"))
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="font-bold">{check.name}</p>
                    <p className="mt-1 text-sm text-[#6b705c]">
                      {check.detail}
                    </p>
                    {check.hint && (
                      <p className="mt-1 text-xs text-[#9c7a20]">
                        {check.hint}
                      </p>
                    )}
                  </div>

                  <span
                    className={`shrink-0 rounded-full border px-3 py-1 text-xs font-bold ${meta.classes}`}
                  >
                    {meta.icon} {meta.label}
                  </span>
                </div>
              </div>
            );
          })}
        </section>
      </div>
    </main>
  );
}
