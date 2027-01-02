// Every job, visit or customer in one read, for the pages that go through all
// of them. The database puts the list together (migration 180); reading it
// 1000 rows at a time meant waiting on several trips. Until that's run, this
// reads the old way.
import "server-only";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { supabaseServer } from "@/lib/supabase-server";

export type JobRow = {
  jobber_job_id: string;
  jobber_client_id: string | null;
  customer_name: string | null;
  title: string | null;
  job_number: string | null;
  job_status: string | null;
  job_type: string | null;
  source: string | null;
  total: number | string | null;
  recurrence_frequency: string | null;
  recurrence_anchor_date: string | null;
  recurrence_cancelled_at: string | null;
  end_at: string | null;
  updated_at: string | null;
};
export type VisitRow = {
  jobber_visit_id: string;
  jobber_job_id: string | null;
  jobber_client_id: string | null;
  title: string | null;
  visit_status: string | null;
  job_status: string | null;
  start_at: string | null;
  end_at: string | null;
  completed_at: string | null;
  price_override: number | string | null;
};
export type CustomerRow = {
  jobber_client_id: string;
  full_name: string | null;
  first_name: string | null;
  last_name: string | null;
  company_name: string | null;
  email: string | null;
  phone: string | null;
  address_line_1: string | null;
  city: string | null;
  postal_code: string | null;
  tags: string[] | null;
  created_at: string;
  permanently_canceled_at: string | null;
  permanently_canceled_reason: string | null;
};

const JOB = "jobber_job_id, jobber_client_id, customer_name, title, job_number, job_status, job_type, source, total, recurrence_frequency, recurrence_anchor_date, recurrence_cancelled_at, end_at, updated_at";
const VISIT = "jobber_visit_id, jobber_job_id, jobber_client_id, title, visit_status, job_status, start_at, end_at, completed_at, price_override";
const CUSTOMER =
  "jobber_client_id, full_name, first_name, last_name, company_name, email, phone, address_line_1, city, postal_code, tags, created_at, permanently_canceled_at, permanently_canceled_reason";

async function inOneGo<T>(name: string, args: Record<string, string>, inPages: () => ReturnType<typeof fetchAllRows<T>>): Promise<T[]> {
  const { data, error } = await supabaseServer.rpc(name, args);
  if (!error && Array.isArray(data)) return data as T[];
  const pages = await inPages();
  if (pages.error) throw new Error(pages.error.message);
  return pages.data;
}

export const allJobs = () =>
  inOneGo<JobRow>("all_jobs", {}, () => fetchAllRows<JobRow>((a, b) => supabaseServer.from("jobber_jobs").select(JOB).order("jobber_job_id").range(a, b)));

// With dates, only visits scheduled from `from` up to, not including, `until`.
export const allVisits = (between?: { from: string; until: string }) =>
  inOneGo<VisitRow>("all_visits", between ? { from_at: between.from, until_at: between.until } : {}, () =>
    fetchAllRows<VisitRow>((a, b) => {
      const query = supabaseServer.from("jobber_visits").select(VISIT);
      return (between ? query.gte("start_at", between.from).lt("start_at", between.until) : query).order("jobber_visit_id").range(a, b);
    }),
  );

export const allCustomers = () =>
  inOneGo<CustomerRow>("all_customers", {}, () =>
    fetchAllRows<CustomerRow>((a, b) =>
      supabaseServer.from("customers").select(CUSTOMER).not("jobber_client_id", "is", null).order("jobber_client_id").range(a, b),
    ),
  );
