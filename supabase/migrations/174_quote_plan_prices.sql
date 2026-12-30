-- Plan prices typed on each quote, and "once a year" as a job schedule
-- (2026-12-30). Blank means that plan isn't offered on that quote.
alter table quotes add column if not exists plan_monthly_price numeric(10, 2);
alter table quotes add column if not exists plan_full_price numeric(10, 2);

alter table jobber_jobs drop constraint if exists jobber_jobs_recurrence_frequency_check;
alter table jobber_jobs add constraint jobber_jobs_recurrence_frequency_check
  check (recurrence_frequency is null or recurrence_frequency in
    ('weekly', 'biweekly', 'bimonthly', 'monthly', 'quarterly', 'triannual', 'semiannual', 'annual'));

select 'done' as result;
