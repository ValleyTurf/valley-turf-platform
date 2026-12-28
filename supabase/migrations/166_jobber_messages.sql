-- Texts and emails from the Jobber years, copied out before the account
-- closed (2026-12-27). Kept apart from contact_history so old messages
-- never count as unread or needing a reply. Shown in Contact History and
-- the message thread.
create table if not exists jobber_messages (
  id text primary key,                 -- Jobber's own message id
  jobber_client_id text references customers(jobber_client_id) on delete set null,
  client_name text,                    -- as Jobber had it
  contact text,                        -- the customer's phone digits or email
  channel text not null check (channel in ('sms', 'email')),
  direction text not null check (direction in ('inbound', 'outbound')),
  type text not null,                  -- "Text from client", "Visit reminder"
  subject text,
  -- null: an automatic message whose wording wasn't copied.
  body text,
  sent_by text,
  status text,
  sent_at timestamptz not null,
  opened_on date
);
create index if not exists jobber_messages_client_idx on jobber_messages (jobber_client_id, sent_at desc);
alter table jobber_messages enable row level security;
