-- Faster pages and quicker customer emails (Ryan, 2027-01-02). Safe to run
-- twice. Changes no data.

-- Every job, visit and customer in one answer. Supabase hands over at most
-- 1000 rows at a time, so Customers, Jobs, Revenue and Recurring Revenue were
-- asking again and again, and waiting each time (lib/wholeTables.ts).
create or replace function public.all_jobs() returns json
language sql stable set search_path = public as $$
  select coalesce(json_agg(j), '[]'::json) from (
    select jobber_job_id, jobber_client_id, customer_name, title, job_number, job_status, job_type, source, total,
      recurrence_frequency, recurrence_anchor_date, recurrence_cancelled_at, end_at, updated_at
    from jobber_jobs order by jobber_job_id
  ) j
$$;

create or replace function public.all_visits(from_at timestamptz default null, until_at timestamptz default null) returns json
language sql stable set search_path = public as $$
  select coalesce(json_agg(v), '[]'::json) from (
    select jobber_visit_id, jobber_job_id, jobber_client_id, title, visit_status, job_status, start_at, end_at, completed_at, price_override
    from jobber_visits
    where (from_at is null or start_at >= from_at) and (until_at is null or start_at < until_at)
    order by jobber_visit_id
  ) v
$$;

create or replace function public.all_customers() returns json
language sql stable set search_path = public as $$
  select coalesce(json_agg(c), '[]'::json) from (
    select jobber_client_id, full_name, first_name, last_name, company_name, email, phone, address_line_1, city, postal_code,
      tags, created_at, permanently_canceled_at, permanently_canceled_reason
    from customers where jobber_client_id is not null order by jobber_client_id
  ) c
$$;

-- Only the CRM's own server can ask.
revoke all on function public.all_jobs() from public, anon, authenticated;
revoke all on function public.all_visits(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.all_customers() from public, anon, authenticated;
grant execute on function public.all_jobs() to service_role;
grant execute on function public.all_visits(timestamptz, timestamptz) to service_role;
grant execute on function public.all_customers() to service_role;

-- Gmail's own marker for "something changed", so a check every 10 minutes
-- stops right away when nothing has.
alter table gmail_mailboxes add column if not exists history_id text;

notify pgrst, 'reload schema';
