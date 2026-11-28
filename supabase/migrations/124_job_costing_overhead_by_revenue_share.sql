-- Fix how invoice_cost_breakdown spreads monthly overhead across invoices.
--
-- Before: total_overhead for the month was divided EVENLY by
-- monthly_financials.invoice_count, so every invoice carried the same
-- ~$18-21 whether it was a $115 monthly visit or a $350 quarterly
-- cleaning (cheap invoices looked worse than they are, big ones better),
-- and voided invoices still counted in the divisor, which shrank every
-- real invoice's share and made margins look slightly better than they
-- were.
--
-- After: each month's overhead is split by REVENUE SHARE among the
-- month's non-void invoices only (an invoice worth 2% of the month's
-- revenue carries 2% of the month's overhead). Void invoices carry 0.
-- The month's per-invoice overhead still adds back up to exactly
-- overhead_by_month.total_overhead, so nothing is gained or lost, only
-- moved to where it belongs.
--
-- Column names, order and types are unchanged (Postgres requires that
-- for create or replace view), so no app code needs to change.
create or replace view invoice_cost_breakdown as
with month_revenue as (
  select
    to_char(i.issue_date::timestamp with time zone, 'YYYY-MM'::text) as month,
    sum(i.total) as revenue_total
  from jobber_invoices i
  where coalesce(i.status, '') not ilike 'void%'
  group by 1
),
base as (
  select
    ji.jobber_invoice_id,
    ji.invoice_number,
    ji.jobber_client_id,
    ji.customer_name,
    ji.issue_date,
    ji.total as revenue,
    coalesce(imc.material_cost, 0::numeric) + coalesce(iec.equipment_cost, 0::numeric) as direct_cost,
    case
      when coalesce(ji.status, '') ilike 'void%' then 0::double precision
      else coalesce(
        ob.total_overhead * ji.total::double precision
          / nullif(mr.revenue_total, 0)::double precision,
        0::double precision
      )
    end as overhead_raw,
    isc.service_category
  from jobber_invoices ji
    left join invoice_material_cost imc on imc.jobber_invoice_id = ji.jobber_invoice_id
    left join invoice_equipment_cost iec on iec.jobber_invoice_id = ji.jobber_invoice_id
    left join invoice_service_category isc on isc.jobber_invoice_id = ji.jobber_invoice_id
    left join overhead_by_month ob
      on ob.month = to_char(ji.issue_date::timestamp with time zone, 'YYYY-MM'::text)
    left join month_revenue mr
      on mr.month = to_char(ji.issue_date::timestamp with time zone, 'YYYY-MM'::text)
)
select
  b.jobber_invoice_id,
  b.invoice_number,
  b.jobber_client_id,
  b.customer_name,
  b.issue_date,
  b.revenue,
  b.direct_cost,
  round(b.overhead_raw::numeric, 2) as overhead_allocated,
  round(((b.revenue - b.direct_cost)::double precision - b.overhead_raw)::numeric, 2) as estimated_profit,
  b.service_category
from base b;
