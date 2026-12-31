-- What a customer wrote on Google, shown on their city's page of the website,
-- and what they tell us privately when they rate a visit (Ryan, 2026-12-31).
alter table customer_reviews add column if not exists review_text text;
alter table invoice_ratings add column if not exists comment text;

select 'ready' as result,
  (select count(*) from customer_reviews where left_review) as past_reviewers;
