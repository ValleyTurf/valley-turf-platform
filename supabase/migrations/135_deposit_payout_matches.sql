-- A bank deposit that is a Stripe or Jobber payout (many customer payments
-- bundled together, fees already taken out), matched on Reconciliation >
-- Match Deposits. The payments themselves were already recorded one by one
-- when they happened, so matching only files the deposit (it is not new
-- income) and records which payout it was. A payout can only be matched
-- to one deposit.
create table if not exists deposit_payout_matches (
  expense_id uuid primary key references expenses(id) on delete cascade,
  source text not null check (source in ('stripe', 'jobber')),
  payout_id text not null unique,
  amount numeric(12, 2) not null,
  created_by_user_id uuid references users(id) on delete set null,
  created_by_name text,
  created_at timestamptz not null default now()
);
