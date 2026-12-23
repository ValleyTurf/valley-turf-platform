-- Website photos: on for every customer by default (Ryan, 2026-12-23),
-- instead of off until staff check the box. Uncheck "OK to use photos"
-- on a customer's Property Profile if they ask us not to; their photos
-- leave the website right away.
--
-- gallery_consent_at stays empty for customers switched on here. It only
-- ever holds a date when someone checked the box by hand, so the record
-- still shows who was actually asked and who is on by default.
alter table customers alter column gallery_consent set default true;
update customers set gallery_consent = true where gallery_consent = false;
