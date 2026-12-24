-- Jobber and QuickBooks are disconnected (Ryan, 2026-12-24). The app no
-- longer talks to either, so throw away the saved sign-ins.
--
-- The jobber_* tables stay: despite the name they hold this app's own
-- customers, jobs, visits, invoices and payments.
delete from jobber_tokens;
delete from quickbooks_tokens;

-- Everyone is billed from here now.
update customers set native_invoicing_enabled = true where native_invoicing_enabled is distinct from true;
alter table customers alter column native_invoicing_enabled set default true;
