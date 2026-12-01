-- Lets an invoice count in a different month than the date Jobber has on
-- it (for example an invoice sent at the end of November for December
-- service). Revenue, job costing, and the other reports all read
-- jobber_invoices.issue_date, and every Jobber sync rewrites that column,
-- so a plain edit would be undone. This adds an override column plus a
-- trigger that puts the override into issue_date on every insert/update.
-- The syncs never write issue_date_override, so it is never overwritten.
-- Clear the override (set it to null) and the next sync restores Jobber's
-- date.
alter table jobber_invoices add column if not exists issue_date_override date;

create or replace function apply_invoice_issue_date_override()
returns trigger
language plpgsql
as $$
begin
  if new.issue_date_override is not null then
    new.issue_date := new.issue_date_override;
  end if;
  return new;
end;
$$;

drop trigger if exists jobber_invoices_issue_date_override on jobber_invoices;

create trigger jobber_invoices_issue_date_override
  before insert or update on jobber_invoices
  for each row
  execute function apply_invoice_issue_date_override();
