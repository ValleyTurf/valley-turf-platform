-- Draft invoices no longer count as owed (Ryan, 2026-12-19: Ryan Sawyer
-- showed $250 due from Jobber invoice #1242 -- a draft with no issue
-- date, for the same visit as the native INV-2026-0030 he paid). A draft
-- was never sent, so it isn't owed and isn't revenue. Same approach as
-- 141: invoice_financials_all keeps the original definition and
-- invoice_financials filters it. Safe to run twice; needs 141 first.
create or replace view public.invoice_financials as
select f.*
from public.invoice_financials_all f
where not exists (
  select 1
  from public.jobber_invoices j
  where j.jobber_invoice_id = f.jobber_invoice_id
    and lower(coalesce(j.status, '')) in ('void', 'voided', 'draft')
);
