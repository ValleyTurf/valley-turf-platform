-- Whether the bank has finished a charge (Reconciliation). Filled by the
-- bank feed sync, including for charges already saved.
--   posted   the bank counts it
--   pending  still pending, so the bank's balance may not count it yet
--   gone     the bank dropped it (a canceled hold, or an old copy)
-- null = not from the feed, or older than the sync looks back.
alter table expenses add column if not exists bank_status text
  check (bank_status in ('posted', 'pending', 'gone'));
