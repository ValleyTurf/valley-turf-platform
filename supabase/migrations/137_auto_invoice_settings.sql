-- Invoice automatically when a visit is completed (Settings > Autopay).
-- Off until turned on. Singleton row, same pattern as
-- daily_digest_settings.
create table if not exists auto_invoice_settings (
  id integer primary key default 1,
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint auto_invoice_settings_singleton check (id = 1)
);

insert into auto_invoice_settings (id, enabled)
values (1, false)
on conflict (id) do nothing;
