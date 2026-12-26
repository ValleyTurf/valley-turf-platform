-- Google Maps rankings by location (Reports > Map Rankings). One row per
-- scan of one search over one map view.
create table if not exists map_rank_scans (
  id uuid primary key default gen_random_uuid(),
  scanned_at timestamptz not null default now(),
  phrase text not null,
  area text not null,             -- near | valley (lib/mapRankingsLogic.ts)
  -- [{lat, lng, rank, top: [place ids], failed}], rank null = not in the
  -- first 20. Place ids only: Google doesn't allow keeping names.
  points jsonb not null,
  total integer not null,
  top3 integer not null,
  found integer not null,
  average_rank numeric(4, 1)
);
create index if not exists map_rank_scans_lookup_idx on map_rank_scans (area, phrase, scanned_at desc);
alter table map_rank_scans enable row level security;

-- What to search for. Edited on the page.
create table if not exists map_rank_phrases (
  phrase text primary key,
  created_at timestamptz not null default now()
);
alter table map_rank_phrases enable row level security;

insert into map_rank_phrases (phrase) values
  ('turf cleaning'),
  ('artificial grass cleaning'),
  ('pet turf cleaning')
on conflict (phrase) do nothing;
