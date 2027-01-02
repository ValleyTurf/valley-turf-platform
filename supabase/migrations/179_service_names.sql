-- One name for each cleaning, without the customer's name in front (Ryan,
-- 2027-01-02): "Gordon - Full Cleaning - Returning" is "Returning Full
-- Cleaning". Every old name is kept in old_title, so this can be undone (see
-- the bottom). Invoices that were already sent aren't touched. Safe to run
-- twice.
begin;

-- 1. How work is sorted into services, in one place. The same rules as
-- before, plus two: a monthly customer's full cleaning is still their monthly
-- plan, and every 4 months is its own plan.
create or replace function public.service_kind(title text) returns text
language sql immutable as $$
  select case
    when title ilike '%initial%' then 'Initial Cleaning'
    when title ilike '%quarter%' then 'Quarterly Cleaning'
    when title ilike '%bimonth%' or title ilike '%bi-month%' then 'Bimonthly Cleaning'
    when title ilike '%monthly full clean%' then 'Monthly Maintenance'
    when title ilike '%triannual%' or title ilike '%every 4 months%' then 'Triannual Cleaning'
    when title ilike '%semi%annual%' then 'Semi-Annual Cleaning'
    when title ilike '%weekly%' then 'Weekly Maintenance'
    when title ilike '%spray only%' or title ilike '%monthly spray%' then 'Spray Only'
    when title ilike '%spray%' or title ilike '%treatment%' then 'Spray / Treatment'
    when title ilike '%full%clean%' then 'Full Cleaning'
    when title ilike '%maintenance%' or title ilike '%monthly%' then 'Monthly Maintenance'
    when title ilike '%dog%' then 'Dog Run Cleanup'
    when title is null then 'Uncategorized'
    else 'Other'
  end
$$;

-- What invoices and jobs are sorted as now, to compare at the end.
create temp table before_invoices on commit drop as
  select jobber_invoice_id, service_category, total from invoice_service_category;
create temp table before_jobs on commit drop as
  select jobber_job_id, service_category from job_service_category;

-- "January 2027 Invoice - Lehi Cove" and "Service for January 2027 (paid
-- ahead)" don't say what the work was, so those go by the visit they're for.
create or replace view invoice_service_category as
select jobber_invoice_id, jobber_client_id, subject, total, issue_date,
  public.service_kind(
    case when subject ~ '^[A-Z][a-z]+ [0-9]{4} Invoice - ' or subject ~ '^Service for .*\(paid ahead\)$' then
      coalesce((select v.title from jobber_visits v where v.jobber_invoice_id = i.jobber_invoice_id order by v.start_at limit 1), subject)
    else subject end
  ) as service_category
from jobber_invoices i;

create or replace view job_service_category as
select jobber_job_id, jobber_client_id, customer_name, job_type, title, service_category,
  service_category = any (array['Monthly Maintenance', 'Quarterly Cleaning', 'Bimonthly Cleaning', 'Triannual Cleaning', 'Semi-Annual Cleaning', 'Weekly Maintenance', 'Spray Only']) as is_recurring_service
from (
  select jobber_job_id, jobber_client_id, customer_name, job_type, title, public.service_kind(title) as service_category from jobber_jobs
) jobs;

-- 2. The new name for an old one. Anything that isn't on the list only loses
-- the customer's name.
create or replace function pg_temp.new_name(old text, frequency text) returns text
language plpgsql immutable as $$
declare
  t text := regexp_replace(regexp_replace(btrim(old), '\s+[\u2013\u2014]\s+', ' - ', 'g'), '\s-(?=[A-Za-z])', ' - ', 'g');
  front text;
begin
  -- The name in front: no service word in it, and no number ("Project 5").
  while t ~ '\s+-\s+' loop
    front := regexp_replace(t, '\s+-\s+.*$', '');
    exit when front ~* '\m(clean|cleaning|cleanup|maintenance|treatment|spray|respray|initial|returning|full|quarterly|annual|semi-?annual|triannual|(bi-?)?(weekly|monthly))\M' or front ~ '[0-9]';
    t := regexp_replace(t, '^.*?\s+-\s+', '');
  end loop;

  return case
    when t ~* '^initial(\s+ful+)?(\s+cleaning)?$' then 'Initial Full Cleaning'
    when t ~* '^full cleaning\s*-\s*returning(\s+customer)?$' then 'Returning Full Cleaning'
    when t ~* '^(maintenance\s*-\s*monthly|monthly maintenance(\s+plan)?|monthly(\s+turf)?\s+cleaning)$' then
      case when frequency = 'bimonthly' then 'Bimonthly Maintenance' else 'Monthly Maintenance' end
    when t ~* '^maintenance\s*-\s*every other month$' then 'Bimonthly Maintenance'
    when t ~* '^full\s*-\s*monthly$' then 'Monthly Full Cleaning'
    when t ~* '^quarter(ly)?(\s+turf)?\s+cleaning$' then 'Quarterly Full Cleaning'
    when t ~* '^ful+ cleaning( service)?$' then 'Full Cleaning'
    when t ~* '^bi-?monthly((\s+turf)?\s+cleaning)?$' then 'Bimonthly Full Cleaning'
    when t ~* '^semi-?annual(\s+turf)?\s+cleaning$' then 'Semi-Annual Full Cleaning'
    when t ~* '^full cleaning\s*-\s*every 4 months$' then 'Triannual Full Cleaning'
    when t ~* '^weekly(\s+turf)?\s+maintenance(\s*-\s*dog park)?$' then 'Weekly Maintenance'
    when t ~* '^bi-?weekly(\s+turf)?\s+maintenance$' then 'Biweekly Maintenance'
    when t ~* '^spray only(\s+treatment)?$' then 'Spray Only'
    else coalesce(nullif(btrim(t), ''), old)
  end;
end
$$;

-- 3. Rename, keeping the old name.
alter table jobber_jobs add column if not exists old_title text;
alter table jobber_visits add column if not exists old_title text;

update jobber_visits v
set old_title = coalesce(v.old_title, v.title), title = pg_temp.new_name(v.title, j.recurrence_frequency)
from jobber_jobs j
where j.jobber_job_id = v.jobber_job_id and pg_temp.new_name(v.title, j.recurrence_frequency) is distinct from v.title;

update jobber_visits v
set old_title = coalesce(v.old_title, v.title), title = pg_temp.new_name(v.title, null)
where not exists (select 1 from jobber_jobs j where j.jobber_job_id = v.jobber_job_id)
  and pg_temp.new_name(v.title, null) is distinct from v.title;

update jobber_jobs
set old_title = coalesce(old_title, title), title = pg_temp.new_name(title, recurrence_frequency)
where pg_temp.new_name(title, recurrence_frequency) is distinct from title;

-- 4. Triannual gets a line in Settings, Schedule Colors. It keeps the green it
-- has now; pick another there any time.
insert into schedule_service_colors (sort_order, label, keywords, color_key, is_default)
select 35, 'Triannual', array['triannual']::text[], 'emerald', false
where not exists (select 1 from schedule_service_colors where 'triannual' = any (keywords));

update schedule_service_colors set label = case label
  when 'Full Cleaning - Returning' then 'Returning Full Cleaning'
  when 'Maintenance Monthly' then 'Monthly Maintenance'
  else 'Monthly Full Cleaning' end
where label in ('Full Cleaning - Returning', 'Maintenance Monthly', 'Full Monthly');

-- What changed. Only invoices titled by month (Other to their plan), the
-- every-4-months plan and the every-2-months job that said Monthly should
-- have moved.
drop table if exists pg_temp.what_changed;
create temp table what_changed as
select 1 as line, 'Visits renamed' as what, count(*)::text as how_many from jobber_visits where old_title is not null
union all select 2, 'Jobs renamed', count(*)::text from jobber_jobs where old_title is not null
union all select 3, 'Different names now on visits', count(distinct title)::text from jobber_visits
union all
select 4, 'Invoices moved: ' || b.service_category || ' to ' || a.service_category, count(*) || ', $' || sum(a.total)
from before_invoices b join invoice_service_category a using (jobber_invoice_id)
where a.service_category <> b.service_category group by b.service_category, a.service_category
union all
select 5, 'Jobs moved: ' || b.service_category || ' to ' || a.service_category, count(*)::text
from before_jobs b join job_service_category a using (jobber_job_id)
where a.service_category <> b.service_category group by b.service_category, a.service_category;

commit;

select what, how_many from what_changed order by line, what;

-- To undo the names:
--   update jobber_visits set title = old_title, old_title = null where old_title is not null;
--   update jobber_jobs set title = old_title, old_title = null where old_title is not null;
