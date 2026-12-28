-- Emails to and from customers, read from Gmail (Settings > Customer
-- Emails). Only messages with a customer's address on them are ever asked
-- for. Kept apart from contact_history, like jobber_messages, so old mail
-- never looks unread or unanswered.
create table if not exists customer_emails (
  id text primary key,                 -- the email's own Message-ID
  jobber_client_id text references customers(jobber_client_id) on delete set null,
  mailbox text not null,
  direction text not null check (direction in ('inbound', 'outbound')),
  from_email text not null,
  subject text,
  body text,
  attachments text[] not null default '{}',   -- file names only
  sent_at timestamptz not null
);
create index if not exists customer_emails_client_idx on customer_emails (jobber_client_id, sent_at desc);
alter table customer_emails enable row level security;

-- Mailboxes whose history has been brought in, so the daily check knows to
-- keep them up to date.
create table if not exists gmail_mailboxes (
  email text primary key,
  started_at timestamptz not null default now(),
  last_checked_at timestamptz,
  last_error text
);
alter table gmail_mailboxes enable row level security;

-- Customers left out: friends and family whose mail isn't business.
create table if not exists gmail_skipped_customers (
  jobber_client_id text primary key references customers(jobber_client_id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table gmail_skipped_customers enable row level security;
