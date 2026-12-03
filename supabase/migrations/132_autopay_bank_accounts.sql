-- Autopay can now use a saved bank account (ACH debit) as well as a card.
-- card_brand holds the bank name and card_last4 the account's last four
-- digits for a bank account, so every screen that already prints
-- "<name> ending in <last4>" keeps working; method_type says which kind it is.
alter table customer_payment_methods
  add column if not exists method_type text not null default 'card';

alter table customer_payment_methods
  drop constraint if exists customer_payment_methods_method_type_check;

alter table customer_payment_methods
  add constraint customer_payment_methods_method_type_check
  check (method_type in ('card', 'us_bank_account'));
