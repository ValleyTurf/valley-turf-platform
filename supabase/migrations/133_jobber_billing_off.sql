-- Tracks which customers who switched to native payments have had their
-- billing turned off in Jobber. Null = still needs it done. The Migration
-- page's "Turn off in Jobber" list shows native customers where this is null.
alter table customers
  add column if not exists jobber_billing_off_at timestamptz;
