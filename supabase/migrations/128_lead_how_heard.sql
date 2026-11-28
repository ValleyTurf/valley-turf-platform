-- "How did you hear about us?" on the website quote form.
-- leads.how_heard holds a referral_sources.value (see migration 099) and is
-- copied onto the customer (customers.referral_source) when a new customer
-- is created from the lead, so marketing results can be measured by channel.
alter table leads add column if not exists how_heard text;

insert into referral_sources (value, label, sort_order) values
  ('nextdoor', 'Nextdoor', 55),
  ('flyer_door_hanger', 'Flyer or door hanger', 65),
  ('yard_sign', 'Yard sign', 66)
on conflict (value) do nothing;
