-- Text transcripts of voicemails, filled in by Twilio's transcription
-- callback (app/api/webhooks/twilio-voicemail-transcript). Keyed by the
-- Twilio recording id so it works for saved customers (contact_history
-- related_id) and unknown callers (unknown_contacts.recording_sid) alike.
create table if not exists voicemail_transcripts (
  recording_sid text primary key,
  transcript text not null,
  created_at timestamptz not null default now()
);
