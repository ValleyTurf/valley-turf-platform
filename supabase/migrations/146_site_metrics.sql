-- Website visits and page speed, collected by the app itself (Ryan,
-- 2026-12-21), so the CRM can show them on Reports > Website & Speed.
-- Written only by /api/metrics/* with the service role; no personal data
-- (no IP address, no names). visitor_id is a random id the browser keeps
-- for 30 days so repeat visits count once.

create table if not exists site_pageviews (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  path text not null,
  referrer_host text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  device text,            -- mobile | tablet | desktop
  country text,           -- from Vercel's geo header
  region text,
  city text,
  visitor_id text,
  session_id text
);
create index if not exists site_pageviews_created_idx on site_pageviews (created_at desc);
alter table site_pageviews enable row level security;

create table if not exists web_vitals (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  app text not null,      -- crm | site
  path text not null,     -- ids replaced with :id
  metric text not null,   -- LCP | INP | CLS | FCP | TTFB
  value double precision not null,
  rating text,            -- good | needs-improvement | poor
  device text,
  navigation_type text
);
create index if not exists web_vitals_created_idx on web_vitals (created_at desc);
create index if not exists web_vitals_app_metric_idx on web_vitals (app, metric, created_at desc);
alter table web_vitals enable row level security;
