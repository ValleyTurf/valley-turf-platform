-- Card disputes (chargebacks), so a customer's bank taking a payment back
-- is flagged in the CRM with its deadline. Filled by Stripe's webhook and a
-- daily check. `alerted` is the last thing staff were told about.
create table if not exists card_disputes (
  stripe_dispute_id text primary key,
  stripe_payment_intent_id text,
  invoice_id uuid references invoices(id) on delete set null,
  jobber_client_id text,
  customer_name text,
  invoice_number text,
  amount numeric(10, 2) not null default 0,
  reason text,
  status text not null,
  respond_by timestamptz,
  opened_at timestamptz not null,
  alerted text,
  updated_at timestamptz not null default now()
);
alter table card_disputes enable row level security;

-- Cities Ryan doesn't want a website page for, so Easiest wins stops
-- suggesting one. Peoria is already a no: too far.
create table if not exists skipped_search_cities (
  city_slug text primary key,
  created_at timestamptz not null default now()
);
alter table skipped_search_cities enable row level security;

insert into skipped_search_cities (city_slug) values ('peoria')
on conflict (city_slug) do nothing;
