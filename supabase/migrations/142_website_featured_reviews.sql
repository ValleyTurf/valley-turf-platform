-- Reviews Ryan picks to show on the website (Settings > Website Reviews).
-- Google's current Places API only hands back 5 "most relevant" reviews,
-- not the newest, so Ryan pastes in the ones he wants featured. When
-- this list is empty the site falls back to the live Google reviews.
create table if not exists website_featured_reviews (
  id uuid primary key default gen_random_uuid(),
  reviewer_name text not null,
  quote text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

alter table website_featured_reviews enable row level security;
