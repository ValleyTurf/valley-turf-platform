-- Which Stripe deposit each payment was in, and the day it reached the bank,
-- for the In Bank column on Invoices & Payments (Ryan, 2027-01-01). Filled in
-- from Stripe by lib/paymentBankDays.ts, past payments included.
alter table payments add column if not exists stripe_payout_id text;
alter table payments add column if not exists in_bank_on date;

select 'ready' as result,
  (select count(*) from payments where status = 'succeeded') as payments_to_look_up;
