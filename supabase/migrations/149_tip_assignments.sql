-- Who got a tip, set by hand (Ryan, 2026-12-22). Tips normally follow the
-- crew assigned to the visit, but visits before August 2026 have no crew
-- in the CRM, so those tips had no name on them for year-end W-2s.
-- A payment with rows here is split evenly between these people instead
-- of the visit's crew.
create table if not exists tip_assignments (
  jobber_payment_id text not null,
  user_id uuid not null references users(id) on delete cascade,
  assigned_by_name text,
  assigned_at timestamptz not null default now(),
  primary key (jobber_payment_id, user_id)
);
alter table tip_assignments enable row level security;
