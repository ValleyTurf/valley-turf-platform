-- Short labels on a customer ("Dog in yard", "HOA", "Snowbird", "VIP",
-- "Call before arriving"), shown on My Day, the Schedule and the customer
-- page, and used to filter the customer list and Campaigns.
alter table customers add column if not exists tags text[] not null default '{}';
create index if not exists customers_tags_idx on customers using gin (tags);
