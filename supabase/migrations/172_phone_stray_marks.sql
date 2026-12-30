-- 468 customers have an apostrophe in front of a good number ('+1480...),
-- put there by the old system's export. Same rules as migration 171, but
-- quote marks and invisible characters around a number no longer count
-- (2026-12-29).
create or replace function public.format_us_phone(raw text)
returns text
language plpgsql immutable set search_path = pg_catalog, pg_temp
as $$
declare
  -- Straight and curly quotes, then the invisible ones: no-break space,
  -- zero-width and text-direction marks.
  marks text := '[''"`' || chr(8216) || chr(8217) || chr(8220) || chr(8221) || chr(160)
             || chr(8203) || '-' || chr(8207) || chr(8234) || '-' || chr(8238) || chr(8288) || chr(65279) || '[:space:]]+';
  clean text := regexp_replace(regexp_replace(raw, '^' || marks, ''), marks || '$', '');
  digits text := regexp_replace(clean, '[^0-9]', '', 'g');
begin
  -- Anything else besides digits and phone punctuation means there's more
  -- in here than a number.
  if raw is null or clean ~ '[^0-9 ().+-]' then return raw; end if;
  if length(digits) = 11 and left(digits, 1) = '1' then
    digits := substr(digits, 2);
  elsif clean ~ '[+]' then
    return raw;
  end if;
  if digits !~ '^[2-9][0-9]{2}[2-9][0-9]{6}$' then return raw; end if;
  return '(' || substr(digits, 1, 3) || ') ' || substr(digits, 4, 3) || '-' || substr(digits, 7);
end
$$;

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

-- Same check as before. digits_lost must be 0.
select
  (select count(*) from phone_originals) as reformatted,
  (select count(*) from phone_originals
    where right(regexp_replace(original, '[^0-9]', '', 'g'), 10) <> regexp_replace(formatted, '[^0-9]', '', 'g')) as digits_lost,
  (select count(*) from customers where trim(phone) <> '' and phone !~ '^\([0-9]{3}\) [0-9]{3}-[0-9]{4}$') as customers_left_as_typed,
  (select string_agg(coalesce(full_name, company_name, 'No name') || ': ' || phone, ', ')
     from (select * from customers where trim(phone) <> '' and phone !~ '^\([0-9]{3}\) [0-9]{3}-[0-9]{4}$' order by full_name limit 40) c) as which_ones;
