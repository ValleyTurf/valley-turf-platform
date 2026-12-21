-- AI CFO monthly memo (Ryan, 2026-12-20, top-10 list 14 #4). One memo
-- per month, written by AI from the month's numbers (kept in `facts` so
-- you can see exactly what it was given). Rewriting replaces it.
create table if not exists cfo_memos (
  month text primary key,          -- YYYY-MM
  memo text not null,
  facts jsonb not null,
  model text,
  created_by_name text,
  created_at timestamptz not null default now(),
  emailed_at timestamptz
);

alter table cfo_memos enable row level security;
