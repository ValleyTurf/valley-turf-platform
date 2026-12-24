-- Which channel marketing spend belongs to (Ryan, 2026-12-24). A vendor
-- can be split and can change over time: The N2 Company bills $520 a
-- month for two neighborhood magazines. Dates and magazines below come
-- from the descriptions on those expenses. New vendors are matched from
-- Marketing Return.
insert into referral_sources (value, label, sort_order) values
  ('tiktok', 'TikTok', 35),
  ('seville', 'Seville', 90),
  ('didnt_say', 'Didn''t say', 9998)
on conflict (value) do nothing;

create table if not exists marketing_spend_rules (
  id uuid primary key default gen_random_uuid(),
  -- Matched anywhere in the expense's vendor name, any case.
  vendor text not null,
  channel text not null references referral_sources(value) on delete cascade,
  share numeric not null default 1 check (share > 0 and share <= 1),
  starts_on date,
  ends_on date,
  created_at timestamptz not null default now()
);
alter table marketing_spend_rules enable row level security;

insert into marketing_spend_rules (vendor, channel, share, starts_on, ends_on)
select * from (values
  ('N2 Company', 'sky_crossing', 1.0, null::date, '2026-01-31'::date),
  ('N2 Company', 'sky_crossing', 0.5, '2026-02-01'::date, null::date),
  ('N2 Company', 'seville', 0.5, '2026-02-01'::date, '2026-06-30'::date),
  ('N2 Company', 'dc_ranch', 0.5, '2026-07-01'::date, null::date)
) as seed(vendor, channel, share, starts_on, ends_on)
where not exists (select 1 from marketing_spend_rules);
