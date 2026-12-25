-- More about slow taps on Reports > Website & Speed: what was tapped,
-- where the time went, and whether the person left the app in the middle
-- (calling, maps, the camera), which isn't the page being slow.
-- metric_id lets repeat reports of the same page visit count once.
alter table web_vitals add column if not exists metric_id text;
alter table web_vitals add column if not exists detail jsonb;
