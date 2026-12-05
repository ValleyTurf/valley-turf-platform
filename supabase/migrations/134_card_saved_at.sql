-- When a customer actually saved their card or bank account. created_at is
-- when the enrollment row was first made (often when the link was generated),
-- and updated_at changes on every autopay toggle, so neither says who signed
-- up most recently. Existing rows are filled with the best date available.
alter table customer_payment_methods
  add column if not exists card_saved_at timestamptz;

update customer_payment_methods cpm
set card_saved_at = coalesce(
  (select max(i.switched_at) from native_migration_invites i where i.jobber_client_id = cpm.jobber_client_id),
  cpm.updated_at,
  cpm.created_at
)
where cpm.stripe_payment_method_id is not null
  and cpm.card_saved_at is null;
