-- More website stats (Ryan, 2026-12-21): time on page and scroll depth
-- per page view, plus site events (quote form started / sent / left,
-- call and text button taps, quote button clicks). Same rules as
-- migration 146: written only by /api/metrics/*, no IP, no names.

alter table site_pageviews add column if not exists view_id text;
alter table site_pageviews add column if not exists engaged_ms integer;
alter table site_pageviews add column if not exists max_scroll integer;
create unique index if not exists site_pageviews_view_id_idx on site_pageviews (view_id) where view_id is not null;

create table if not exists site_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  event text not null,   -- quote_form_start | quote_form_submit | quote_form_abandon | call_click | text_click | quote_cta_click
  path text,
  detail text,           -- e.g. the last form field touched before leaving
  visitor_id text,
  session_id text
);
create index if not exists site_events_created_idx on site_events (created_at desc);
alter table site_events enable row level security;
