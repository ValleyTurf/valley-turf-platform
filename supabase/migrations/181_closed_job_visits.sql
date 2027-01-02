-- Visits nobody marked done on a job that has since been closed: mark them
-- closed with it, so they stop showing as still to do (Brooke Vumbaco's old
-- job 1182, 2027-01-02). Nothing is deleted. Safe to run twice.
update jobber_visits v
set job_status = 'archived'
from jobber_jobs j
where j.jobber_job_id = v.jobber_job_id
  and j.job_status = 'archived'
  and v.completed_at is null
  and v.visit_status is distinct from 'COMPLETED'
  and v.job_status is distinct from 'archived'
  and v.start_at < date_trunc('day', now() at time zone 'America/Phoenix') at time zone 'America/Phoenix'
returning v.customer_name, v.job_number, (v.start_at at time zone 'America/Phoenix')::date as day;
