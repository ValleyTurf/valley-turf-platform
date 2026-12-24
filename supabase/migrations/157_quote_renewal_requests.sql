-- "I'm still interested" on an expired quote (Ryan, 2026-12-24): when the
-- customer asked, so it shows on the quote and only alerts once.
alter table quotes add column if not exists renewal_requested_at timestamptz;
