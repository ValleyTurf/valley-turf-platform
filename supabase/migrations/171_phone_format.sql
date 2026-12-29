-- Every phone number as (480) 555-0123, now and whenever one is saved
-- (2026-12-28). Only a complete US number is touched. An extension, two
-- numbers in one box, a foreign or short number: left exactly as typed.
create or replace function public.format_us_phone(raw text)
returns text
language plpgsql immutable set search_path = pg_catalog, pg_temp
as $$
declare
  digits text := regexp_replace(raw, '[^0-9]', '', 'g');
begin
  -- Anything besides digits and phone punctuation means there's more in
  -- here than a number.
  if raw is null or raw ~ '[^0-9 ().+-]' then return raw; end if;
  if length(digits) = 11 and left(digits, 1) = '1' then
    digits := substr(digits, 2);
  elsif raw ~ '[+]' then
    return raw;
  end if;
  if digits !~ '^[2-9][0-9]{2}[2-9][0-9]{6}$' then return raw; end if;
  return '(' || substr(digits, 1, 3) || ') ' || substr(digits, 4, 3) || '-' || substr(digits, 7);
end
$$;

-- What each number looked like before, in case one ever needs checking.
create table if not exists phone_originals (
  table_name text not null,
  row_id text not null,
  original text not null,
  formatted text not null,
  changed_at timestamptz not null default now(),
  primary key (table_name, row_id)
);
alter table phone_originals enable row level security;

insert into phone_originals (table_name, row_id, original, formatted)
  select 'customers', id::text, phone, format_us_phone(phone) from customers where phone is distinct from format_us_phone(phone)
  union all
  select 'customer_contacts', id::text, phone, format_us_phone(phone) from customer_contacts where phone is distinct from format_us_phone(phone)
  union all
  select 'leads', id::text, phone, format_us_phone(phone) from leads where phone is distinct from format_us_phone(phone)
  union all
  select 'quotes', id::text, recipient_phone, format_us_phone(recipient_phone) from quotes where recipient_phone is distinct from format_us_phone(recipient_phone)
  union all
  select 'quote_drafts', id::text, phone, format_us_phone(phone) from quote_drafts where phone is distinct from format_us_phone(phone)
  union all
  select 'portal_service_requests', id::text, phone, format_us_phone(phone) from portal_service_requests where phone is distinct from format_us_phone(phone)
on conflict (table_name, row_id) do nothing;

update customers set phone = format_us_phone(phone) where phone is distinct from format_us_phone(phone);
update customer_contacts set phone = format_us_phone(phone) where phone is distinct from format_us_phone(phone);
update leads set phone = format_us_phone(phone) where phone is distinct from format_us_phone(phone);
update quotes set recipient_phone = format_us_phone(recipient_phone) where recipient_phone is distinct from format_us_phone(recipient_phone);
update quote_drafts set phone = format_us_phone(phone) where phone is distinct from format_us_phone(phone);
update portal_service_requests set phone = format_us_phone(phone) where phone is distinct from format_us_phone(phone);

-- From here on, however a number is typed or whichever form it comes from.
create or replace function public.tidy_phone()
returns trigger language plpgsql set search_path = public, pg_temp
as $$ begin new.phone := format_us_phone(new.phone); return new; end $$;

create or replace function public.tidy_recipient_phone()
returns trigger language plpgsql set search_path = public, pg_temp
as $$ begin new.recipient_phone := format_us_phone(new.recipient_phone); return new; end $$;

drop trigger if exists tidy_phone on customers;
create trigger tidy_phone before insert or update of phone on customers for each row execute function tidy_phone();
drop trigger if exists tidy_phone on customer_contacts;
create trigger tidy_phone before insert or update of phone on customer_contacts for each row execute function tidy_phone();
drop trigger if exists tidy_phone on leads;
create trigger tidy_phone before insert or update of phone on leads for each row execute function tidy_phone();
drop trigger if exists tidy_phone on quote_drafts;
create trigger tidy_phone before insert or update of phone on quote_drafts for each row execute function tidy_phone();
drop trigger if exists tidy_phone on portal_service_requests;
create trigger tidy_phone before insert or update of phone on portal_service_requests for each row execute function tidy_phone();
drop trigger if exists tidy_phone on quotes;
create trigger tidy_phone before insert or update of recipient_phone on quotes for each row execute function tidy_recipient_phone();

-- The check: how many were reformatted, whether any lost a digit (must be
-- 0), and how many were left alone because they aren't a plain US number.
select
  (select count(*) from phone_originals) as reformatted,
  (select count(*) from phone_originals
    where right(regexp_replace(original, '[^0-9]', '', 'g'), 10) <> regexp_replace(formatted, '[^0-9]', '', 'g')) as digits_lost,
  (select count(*) from customers where trim(phone) <> '' and phone !~ '^\([0-9]{3}\) [0-9]{3}-[0-9]{4}$') as customers_left_as_typed,
  (select string_agg(coalesce(full_name, company_name, 'No name') || ': ' || phone, ', ')
     from (select * from customers where trim(phone) <> '' and phone !~ '^\([0-9]{3}\) [0-9]{3}-[0-9]{4}$' order by full_name limit 40) c) as which_ones;
