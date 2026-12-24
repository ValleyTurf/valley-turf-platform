-- Puts the visits whose costs filled themselves in back on Log Job Costs
-- (Ryan, 2026-12-24). The automatic fill left out crew who didn't run the
-- job timer and all drive time. Everything through Dec 19 was entered by
-- hand and is not touched; the automatic entries are the 12 visits
-- finished Dec 21 to 23. Only Fuel and Labor are cleared: OxyTurf, Infill
-- and equipment came from the crew on My Day and stay. Job timers and the
-- Truck mileage log are not changed. Run once, before logging any of
-- those visits by hand.
delete from visit_material_usage u
using jobber_visits v, materials m
where v.jobber_visit_id = u.jobber_visit_id
  and m.id = u.material_id
  and v.completed_at >= '2026-12-21 00:00:00-07'
  and v.completed_at < '2026-12-24 00:00:00-07'
  and (lower(trim(m.name)) = 'fuel' or m.name ilike 'labor%');
