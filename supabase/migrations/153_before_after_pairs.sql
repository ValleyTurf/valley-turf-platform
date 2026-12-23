-- Before and after pairs for the website (Ryan, 2026-12-23), made on
-- Marketing > Photo Gallery from two photos of the same customer. The
-- photos stay where they are; this only says which two go together.
create table if not exists before_after_pairs (
  id uuid primary key default gen_random_uuid(),
  jobber_client_id text not null,
  before_path text not null,
  after_path text not null,
  created_by_user_id uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (before_path, after_path)
);
alter table before_after_pairs enable row level security;
