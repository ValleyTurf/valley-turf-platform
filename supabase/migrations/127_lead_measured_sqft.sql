-- Square footage measured on the satellite map (/measure) for a lead.
-- Customers already have turf_size_sqft; leads only had the size range
-- the customer picked on the quote form, which is a guess.
alter table leads add column if not exists measured_sqft numeric;
alter table leads add column if not exists measured_at timestamptz;
