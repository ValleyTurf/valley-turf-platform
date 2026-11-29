-- Maintenance log for the company truck (one truck for now). Each row is a
-- service or an odometer reading. "next_due_*" says when that kind of
-- service is due again; the page and the daily email use the latest row of
-- each service type to show what is coming due or overdue.
create table if not exists truck_service_log (
  id uuid primary key default gen_random_uuid(),
  service_date date not null,
  odometer_miles integer check (odometer_miles is null or odometer_miles >= 0),
  service_type text not null,
  vendor text,
  cost numeric(10, 2) check (cost is null or cost >= 0),
  notes text,
  next_due_miles integer,
  next_due_date date,
  created_by_name text,
  created_at timestamptz not null default now()
);

create index if not exists truck_service_log_date_idx on truck_service_log (service_date desc);
