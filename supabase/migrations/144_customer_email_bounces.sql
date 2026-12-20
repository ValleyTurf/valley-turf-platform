-- Email bounce alerts (Ryan, 2026-12-20, top-10 list 13 #4). When an
-- email to a customer bounces or is marked as spam, the customer is
-- flagged so the address gets fixed. Cleared when the email is changed.
alter table customers add column if not exists email_bounced_at timestamptz;
alter table customers add column if not exists email_bounce_reason text;
