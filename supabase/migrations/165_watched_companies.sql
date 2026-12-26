-- Competitors to always include in the review comparison (Reports > How
-- We're Showing Up). Added and removed on the page.
create table if not exists watched_companies (
  place_id text primary key,      -- Google's id, the one thing it lets us keep
  added_as text not null,         -- what Ryan typed, not Google's name
  created_at timestamptz not null default now()
);
alter table watched_companies enable row level security;

insert into watched_companies (place_id, added_as) values
  ('ChIJXY6oMQypK4cRV2VkX02kSwY', 'DinoTurf'),
  ('ChIJvf4CfiQAvIAR-JRJYiaQOlY', 'Turfs Up Dude'),
  ('ChIJyT2tdolNKocRzUhUwpLxPMU', 'Turf Dad'),
  ('ChIJhWC_WWq-U2sRD5AE0PJefeE', 'Valley Turf Pros'),
  ('ChIJHyumtgnieggRWKou-k_T8KM', 'Renew Turf'),
  ('ChIJQcsLiIEUi40RBSjfTpH9y-I', 'Squeaky Clean Turf')
on conflict (place_id) do nothing;
