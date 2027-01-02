-- Monthly invoices for customers who pay one flat price a month, like the HOAs
-- (2027-01-02). A customer with no row here is off. Safe to run twice.
create table if not exists monthly_invoice_settings (
  jobber_client_id text primary key,
  -- 'hold' makes it and waits for a person to send it; 'send' sends it too.
  mode text not null check (mode in ('hold', 'send')),
  updated_at timestamptz not null default now(),
  updated_by_name text
);
alter table monthly_invoice_settings enable row level security;

-- One row per customer per month, so a month is never billed twice.
create table if not exists monthly_invoices_made (
  jobber_client_id text not null,
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  invoice_id uuid references invoices (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (jobber_client_id, month)
);
alter table monthly_invoices_made enable row level security;

-- Lehi Cove and Hampton Villas: made on the 1st and emailed to Carly (Ryan,
-- 2027-01-02). Found by who they are, so this can't turn on anyone else. Shows
-- the two it turned on.
insert into monthly_invoice_settings (jobber_client_id, mode, updated_by_name)
select distinct c.jobber_client_id, 'send', 'Ryan'
  from customers c
  join jobber_jobs j on j.jobber_client_id = c.jobber_client_id
 where c.full_name in ('Lehi Cove', 'Hampton Villas')
   and lower(c.email) = 'carly@balboapropertyservices.com'
   and j.recurrence_frequency in ('weekly', 'biweekly')
   and j.job_status not in ('archived', 'completed')
on conflict (jobber_client_id) do update set mode = excluded.mode, updated_at = now()
returning (select full_name from customers c where c.jobber_client_id = monthly_invoice_settings.jobber_client_id limit 1) as customer, mode;
