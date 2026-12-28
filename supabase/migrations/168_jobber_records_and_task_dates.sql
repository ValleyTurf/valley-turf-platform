-- What was on every Jobber invoice and quote, from its own exports, before
-- the account closed (2026-12-27). Read only: totals and balances still
-- come from jobber_invoices.
create table if not exists jobber_records (
  id text primary key,                 -- "invoice-1372", "quote-617"
  kind text not null check (kind in ('invoice', 'quote')),
  number text not null,
  jobber_client_id text references customers(jobber_client_id) on delete set null,
  client_name text,
  title text,
  status text,
  items jsonb not null default '[]'::jsonb,   -- [{"name", "price"}]
  total numeric(10, 2) not null,
  discount numeric(10, 2) not null default 0,
  notes text,
  turf_size text,
  sent_on date,                        -- issued, for an invoice
  closed_on date                       -- paid, or approved
);
create index if not exists jobber_records_client_idx on jobber_records (jobber_client_id, kind, sent_on desc);
alter table jobber_records enable row level security;

-- Channels Jobber tracked that this list didn't have.
insert into referral_sources (value, label, sort_order) values
  ('website', 'Website', 25),
  ('truck_wrap', 'Truck wrap', 55),
  ('yelp', 'Yelp', 100),
  ('reddit', 'Reddit', 110)
on conflict (value) do nothing;

-- A day a task should come up, and who it's about.
alter table tasks add column if not exists due_on date;
alter table tasks add column if not exists jobber_client_id text references customers(jobber_client_id) on delete set null;
