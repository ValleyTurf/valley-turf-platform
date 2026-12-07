-- Where a website lead came from, recorded automatically by the site
-- (ad click ids, campaign tags, the site that linked to us, the first page
-- they landed on). auto_channel is the referral_sources value worked out
-- from it (google, facebook, instagram, nextdoor), used by Marketing
-- Return when the lead didn't answer "how did you hear about us".
alter table leads add column if not exists attribution jsonb;
alter table leads add column if not exists auto_channel text;
