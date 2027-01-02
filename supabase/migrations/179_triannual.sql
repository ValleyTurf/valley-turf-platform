-- Every 4 months is called Triannual (Ryan, 2027-01-02), like Quarterly and
-- Semi-Annual. Renames the one plan that said "Every 4 months" and gives
-- Triannual a line in Settings, Schedule Colors. It keeps the green it has
-- now; pick another color there any time.
update jobber_jobs set title = replace(title, 'Full Cleaning - Every 4 months', 'Triannual Turf Cleaning')
where title like '%Full Cleaning - Every 4 months%';
update jobber_visits set title = replace(title, 'Full Cleaning - Every 4 months', 'Triannual Turf Cleaning')
where title like '%Full Cleaning - Every 4 months%';

insert into schedule_service_colors (sort_order, label, keywords, color_key, is_default)
select 35, 'Triannual', array['triannual']::text[], 'emerald', false
where not exists (select 1 from schedule_service_colors where 'triannual' = any(keywords));

select
  (select count(*) from jobber_visits where title like '%Triannual Turf Cleaning%') as triannual_visits,
  (select count(*) from schedule_service_colors where 'triannual' = any(keywords)) as triannual_color;
