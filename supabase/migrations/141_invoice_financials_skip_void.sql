-- Void invoices were still counted by the invoice_financials view (and
-- so by customer_financials, which sums it). Ryan, 2026-12-13: Mariscal
-- showed $150 due for Jobber #1349, voided in Jobber after she paid the
-- same $150 on native INV-2026-0074. Every payment of hers was recorded;
-- the void invoice's unpaid $150 was the balance.
--
-- invoice_financials was built by hand in Supabase (not in these
-- migrations), so rather than rewrite it, its current definition is kept
-- as invoice_financials_all and invoice_financials becomes the same rows
-- minus void invoices. Same columns, same order, so customer_financials
-- and every report reading it keep working and now skip voids too.
-- Safe to run twice.
do $$
declare
  original text;
begin
  if to_regclass('public.invoice_financials_all') is null then
    original := rtrim(pg_get_viewdef('public.invoice_financials'::regclass, true), E'; \n');
    execute 'create view public.invoice_financials_all as ' || original;
  end if;

  execute $v$
    create or replace view public.invoice_financials as
    select f.*
    from public.invoice_financials_all f
    where not exists (
      select 1
      from public.jobber_invoices j
      where j.jobber_invoice_id = f.jobber_invoice_id
        and lower(coalesce(j.status, '')) in ('void', 'voided')
    )
  $v$;
end $$;
