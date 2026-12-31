-- Who has left a Google review, who has been asked, and who not to ask
-- (Ryan, 2026-12-31). One row per customer, made the first time any of
-- those happens. See lib/reviewAsks.ts.
create table if not exists customer_reviews (
  jobber_client_id text primary key,
  left_review boolean not null default false,
  -- The name on the Google review, when it was matched from there.
  reviewer_name text,
  never_ask boolean not null default false,
  -- "Not now": skipped for this visit, and back on the list after the next.
  skipped_visit_id text,
  last_asked_at timestamptz,
  last_asked_by text,
  updated_by_name text,
  updated_at timestamptz not null default now()
);

alter table customer_reviews enable row level security;

select 'customer_reviews ready' as result, count(*) as rows from customer_reviews;
