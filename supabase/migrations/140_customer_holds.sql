-- Vacation hold: pause a recurring customer between two dates.
-- Visits in the window are removed when the hold is saved, the visit
-- generator skips those dates, pay-ahead bills only the visits left, and
-- service picks back up on its own after end_date. Ending a hold early
-- puts the remaining visits back.
create table if not exists customer_holds (
  id uuid primary key default gen_random_uuid(),
  jobber_client_id text not null,
  start_date date not null,
  end_date date not null,
  reason text,
  visits_removed integer not null default 0,
  created_by_name text,
  created_at timestamptz not null default now(),
  ended_early_at timestamptz,
  constraint customer_holds_dates check (end_date >= start_date)
);

create index if not exists customer_holds_client_idx on customer_holds (jobber_client_id, end_date);

alter table customer_holds enable row level security;
