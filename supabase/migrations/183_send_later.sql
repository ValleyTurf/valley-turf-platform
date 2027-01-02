-- Texts and emails written now and sent later, and texts to a group
-- (2027-01-02). One row per person. Safe to run twice.
create table if not exists scheduled_messages (
  id uuid primary key default gen_random_uuid(),
  jobber_client_id text not null,
  channel text not null check (channel in ('sms', 'email')),
  body text not null,
  send_at timestamptz not null,
  -- held: they wrote back first, or its time passed without it going out.
  status text not null default 'waiting' check (status in ('waiting', 'sending', 'sent', 'held', 'failed', 'canceled')),
  note text,
  -- The same for everyone in one Text a Group.
  group_id uuid,
  -- The visit it was booked with, if any.
  visit_id text,
  created_by_user_id text,
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists scheduled_messages_due on scheduled_messages (status, send_at);
create index if not exists scheduled_messages_client on scheduled_messages (jobber_client_id);
alter table scheduled_messages enable row level security;
