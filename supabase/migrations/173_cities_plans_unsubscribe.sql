-- 1. Bot sign-ups (2026-12-30, Ryan: "delete customers that have gibberish
--    in the city name"). These eight, by their exact ids, and only while
--    nothing has ever been booked, billed or written for them:
--      Bjakind (Tjghjh), Vtksha (Wzexcrrhv), Bgvnu (Vzcscsv),
--      Swttrui (Brpwegmlbb), sahib (wsdfv), Enhla (Hujzftwhjl),
--      Fqilqcmd (Feznc), Lsfva (Plaglyfux)
with gone as (
  delete from customers c
   where c.jobber_client_id in (
     'native-6382aaa6-c870-46d3-a93d-6749f6588255', 'native-3bd36984-57ad-4118-aa65-c51e3552f2dd',
     'native-40ff8238-227d-46ad-a25b-849830d0058c', 'native-0db7a0a0-e50f-4a44-b9bc-179f81fe3b05',
     'native-60b49602-44b6-4873-a5f5-3a5d95672bbd', 'native-636f0da9-25e6-4dc4-86aa-95a12bfa83e7',
     'native-7e178b0b-d406-432b-a64b-cabd1328106a', 'native-eae99caa-d023-4f71-9d6c-bc85c126c5d3')
     and c.city in ('Tjghjh', 'Wzexcrrhv', 'Vzcscsv', 'Brpwegmlbb', 'wsdfv', 'Hujzftwhjl', 'Feznc', 'Plaglyfux')
     and not exists (select 1 from jobber_jobs j where j.jobber_client_id = c.jobber_client_id)
     and not exists (select 1 from jobber_visits v where v.jobber_client_id = c.jobber_client_id)
     and not exists (select 1 from jobber_invoices i where i.jobber_client_id = c.jobber_client_id)
     and not exists (select 1 from invoices i where i.jobber_client_id = c.jobber_client_id)
     and not exists (select 1 from contact_history h where h.jobber_client_id = c.jobber_client_id)
  returning c.id
)
delete from phone_originals p using gone where p.table_name = 'customers' and p.row_id = gone.id::text;

-- 2. One spelling per city, now and whenever one is saved.
create or replace function public.tidy_city_name(raw text)
returns text
language plpgsql immutable set search_path = pg_catalog, pg_temp
as $$
declare
  clean text := regexp_replace(btrim(raw), '\s+', ' ', 'g');
  known text;
begin
  if raw is null then return null; end if;
  clean := regexp_replace(clean, '\s*,?\s+(az|arizona)\.?$', '', 'i');
  if lower(clean) = 'tuscon' then return 'Tucson'; end if;
  if lower(clean) = 'laveen village' then return 'Laveen'; end if;
  select name into known from unnest(array[
    'Ahwatukee', 'Anthem', 'Apache Junction', 'Avondale', 'Buckeye', 'Carefree', 'Casa Grande', 'Cave Creek',
    'Chandler', 'Coolidge', 'El Mirage', 'Eloy', 'Florence', 'Fort McDowell', 'Fountain Hills', 'Gilbert',
    'Glendale', 'Gold Canyon', 'Goodyear', 'Guadalupe', 'Laveen', 'Litchfield Park', 'Maricopa', 'Mesa',
    'New River', 'Paradise Valley', 'Peoria', 'Phoenix', 'Queen Creek', 'Rio Verde', 'San Tan Valley',
    'Scottsdale', 'Sun City', 'Sun City West', 'Sun Lakes', 'Surprise', 'Tempe', 'Tolleson', 'Tucson',
    'Waddell', 'Wickenburg', 'Youngtown']) as name
   where lower(name) = lower(clean);
  if known is not null then return known; end if;
  if clean = lower(clean) or clean = upper(clean) then return initcap(clean); end if;
  return clean;
end
$$;

update customers set city = tidy_city_name(city) where city is distinct from tidy_city_name(city);
update leads set city = tidy_city_name(city) where city is distinct from tidy_city_name(city);

create or replace function public.tidy_city()
returns trigger language plpgsql set search_path = public, pg_temp
as $$ begin new.city := tidy_city_name(new.city); return new; end $$;

drop trigger if exists tidy_city on customers;
create trigger tidy_city before insert or update of city on customers for each row execute function tidy_city();
drop trigger if exists tidy_city on leads;
create trigger tidy_city before insert or update of city on leads for each row execute function tidy_city();

-- 3. The plan someone picks on their quote, at the price they were shown.
alter table quotes add column if not exists plan_choice text;
alter table quotes add column if not exists plan_price numeric(10, 2);
alter table quotes add column if not exists plan_chosen_at timestamptz;

-- 4. Shown at the bottom of campaign emails, which the law asks for.
alter table business_settings add column if not exists mailing_address text;

-- The check: gibberish_left should be 0.
select
  (select count(*) from customers where city in ('Tjghjh', 'Wzexcrrhv', 'Vzcscsv', 'Brpwegmlbb', 'wsdfv', 'Wsdfv', 'Hujzftwhjl', 'Feznc', 'Plaglyfux')) as gibberish_left,
  (select count(*) from customers) as customers,
  (select string_agg(city || ' ' || n, ', ' order by city) from (select city, count(*) as n from customers where city is not null and city <> '' group by city) c) as cities;
