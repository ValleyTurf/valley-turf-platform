-- Year-End Books (Ryan, 2026-12-24): balance sheet, equipment list and
-- draws by owner, the parts of QuickBooks the CRM didn't cover yet.

-- Who owns the business. Shares are what the owners told us.
create table if not exists business_owners (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  share numeric not null check (share > 0 and share <= 1),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
insert into business_owners (name, share, sort_order) values
  ('Ryan Gordon', 0.5, 1),
  ('Brittanie Gordon', 0.5, 2)
on conflict (name) do nothing;

-- Whose draw or contribution a journal entry is.
alter table expenses
  add column if not exists owner_id uuid references business_owners(id) on delete set null;

-- Bank interest and dividends: money in that isn't from customers.
alter table expenses drop constraint if exists expenses_ledger_type_check;
alter table expenses add constraint expenses_ledger_type_check check (
  ledger_type is null
  or ledger_type in (
    'owner_draw', 'loan_payment', 'internal_transfer',
    'owner_contribution', 'revenue_deposit', 'other_income'
  )
);

-- Off for an account that shows in the bank feed but isn't the
-- business's (for example a loan in an owner's own name).
alter table bank_accounts
  add column if not exists on_balance_sheet boolean not null default true;

-- Equipment and vehicles: what was bought, when, for how much.
create table if not exists equipment_assets (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  purchased_on date not null,
  cost numeric(12, 2) not null check (cost > 0),
  -- Years it's spread over on our own balance sheet. The tax deduction is
  -- the accountant's call.
  life_years integer not null default 5 check (life_years between 1 and 40),
  -- The expense this was bought with, when it's already on the P&L.
  expense_id uuid unique references expenses(id) on delete set null,
  in_expenses boolean not null default false,
  sold_on date,
  sold_for numeric(12, 2),
  notes text,
  created_at timestamptz not null default now()
);

-- One saved balance sheet per date. 'entered' is typed in (the numbers we
-- started with, from QuickBooks); 'saved' is a copy of ours at year end.
-- December 31 of one year is the start of the next.
create table if not exists balance_sheets (
  as_of date primary key,
  source text not null check (source in ('entered', 'saved')),
  lines jsonb not null,
  equity numeric(12, 2) not null,
  saved_by_name text,
  saved_at timestamptz not null default now()
);

-- Things the CRM can't see on its own, for one year's balance sheet: cash
-- on hand, a truck loan at another bank, payroll taxes owed.
create table if not exists balance_sheet_items (
  id uuid primary key default gen_random_uuid(),
  year integer not null,
  side text not null check (side in ('asset', 'liability')),
  name text not null,
  amount numeric(12, 2) not null check (amount >= 0),
  created_at timestamptz not null default now()
);
create index if not exists balance_sheet_items_year_idx on balance_sheet_items (year);

alter table business_owners enable row level security;
alter table equipment_assets enable row level security;
alter table balance_sheets enable row level security;
alter table balance_sheet_items enable row level security;
