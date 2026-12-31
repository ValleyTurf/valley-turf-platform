-- Retired links and QR codes move to a closed list at the bottom of Links &
-- QR Codes (Ryan, 2026-12-31). The link itself keeps working.
alter table campaigns add column if not exists retired_at timestamptz;

select 'retired_at ready' as result, count(*) as campaigns from campaigns;
