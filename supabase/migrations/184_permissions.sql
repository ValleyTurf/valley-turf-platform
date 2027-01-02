-- The switches on Settings, Permissions (2027-01-02): one row for each switch of
-- each column. `who` is 'manager', 'staff', or 'user:' and a person's id for
-- someone with their own column. Empty until something is saved, and until
-- then everyone keeps what they could already do. Safe to run twice.
create table if not exists access_switches (
  who text not null,
  permission text not null,
  allowed boolean not null,
  updated_at timestamptz not null default now(),
  primary key (who, permission)
);
alter table access_switches enable row level security;
