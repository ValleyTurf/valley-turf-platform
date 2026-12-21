-- Google account connection for Search Console (Ryan, 2026-12-21). A new
-- service account can't be added to Search Console right now (Google
-- bug), so the CRM signs in as Ryan's own Google account once, read-only,
-- and keeps the refresh token here, encrypted (lib/totp.ts encryptSecret).
create table if not exists google_connections (
  id text primary key,                -- 'search_console'
  refresh_token_encrypted text not null,
  google_email text,
  scope text,
  connected_by_name text,
  connected_at timestamptz not null default now()
);
alter table google_connections enable row level security;
