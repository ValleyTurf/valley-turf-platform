-- Two-step sign-in for CRM logins: a code texted to the person's phone,
-- or a code from an authenticator app. Recovery codes cover a lost phone.
--
-- two_factor_enabled        false until the person proves it works by
--                           typing a code during setup.
-- two_factor_method         'sms' or 'app'.
-- two_factor_phone          the number codes are texted to (E.164). Kept
--                           separate from users.phone (the "Call" number)
--                           so changing that can't quietly redirect codes.
-- two_factor_recovery_hashes SHA-256 hashes of unused one-time recovery codes.
-- totp_secret_enc / totp_last_step   authenticator-app secret (AES-256-GCM
--                           encrypted by the app) and last accepted 30s step.
-- sms_code_*                the currently valid texted code (hashed), when
--                           it expires, when it was sent (30s resend
--                           cooldown) and wrong-guess count (5 max).
alter table users add column if not exists two_factor_enabled boolean not null default false;
alter table users add column if not exists two_factor_method text check (two_factor_method in ('sms', 'app'));
alter table users add column if not exists two_factor_phone text;
alter table users add column if not exists two_factor_enrolled_at timestamptz;
alter table users add column if not exists two_factor_recovery_hashes text[] not null default '{}';
alter table users add column if not exists totp_secret_enc text;
alter table users add column if not exists totp_last_step bigint;
alter table users add column if not exists sms_code_hash text;
alter table users add column if not exists sms_code_expires_at timestamptz;
alter table users add column if not exists sms_code_sent_at timestamptz;
alter table users add column if not exists sms_code_attempts integer not null default 0;
