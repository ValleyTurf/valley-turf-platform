-- "Don't use" on Marketing > Photo Gallery (Ryan, 2026-12-23): photos
-- looked at and passed over, so they leave the review list. The photo
-- itself stays on the customer. Undo from the "Not using" tab.
create table if not exists hidden_gallery_photos (
  photo_path text primary key,
  hidden_by_user_id uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table hidden_gallery_photos enable row level security;
