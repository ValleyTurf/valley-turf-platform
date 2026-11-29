-- Mileage log for the company vehicle. A "route" entry is the day's drive
-- (home -> each completed visit in order -> home), added up automatically
-- from Google's driving distances; "extra" entries are trips added by hand
-- (supply runs, bank, anything else for the business).
create table if not exists mileage_entries (
  id uuid primary key default gen_random_uuid(),
  trip_date date not null,
  kind text not null check (kind in ('route', 'extra')),
  miles numeric(8, 1) not null check (miles >= 0),
  purpose text not null default 'Customer service visits',
  description text,
  stops jsonb,
  -- True when some drive could not be measured (no address or Google
  -- failed), so the total is lower than the real miles.
  incomplete boolean not null default false,
  created_by_name text,
  created_at timestamptz not null default now()
);

create index if not exists mileage_entries_trip_date_idx on mileage_entries (trip_date);

-- At most one automatic route entry per day.
create unique index if not exists mileage_entries_one_route_per_day
  on mileage_entries (trip_date) where kind = 'route';
