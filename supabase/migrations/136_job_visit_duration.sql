-- How long each visit of a job should be scheduled for, in minutes. Set
-- from Schedule > Visit Lengths, which learns it from how long the crew's
-- job timers actually run. Null = the default (60 minutes). Used when a
-- recurring job's future visits are generated.
alter table jobber_jobs
  add column if not exists visit_duration_minutes integer
    check (visit_duration_minutes is null or (visit_duration_minutes between 15 and 600));
