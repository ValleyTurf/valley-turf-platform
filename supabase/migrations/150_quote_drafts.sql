-- Unfinished website quote forms (Ryan, 2026-12-22): someone typed a
-- phone or email on /request-quote and left without sending. Shown on
-- Leads for a personal call or email. The form says this may happen.
-- Rows go away when the form is sent, when they're added as a lead or
-- dismissed, and after 30 days.
create table if not exists quote_drafts (
  id uuid primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  full_name text,
  email text,
  phone text,
  street text,
  city text,
  zip text,
  turf_size_range text,
  notes text,
  how_heard text,
  last_field text,
  attribution jsonb
);
create index if not exists quote_drafts_updated_idx on quote_drafts (updated_at desc);
alter table quote_drafts enable row level security;
