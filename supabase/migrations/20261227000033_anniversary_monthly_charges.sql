-- Calculate each resident's monthly rent cycle from their day of joining (admission_date)
-- rather than from the 1st of every calendar month.
-- Example: joining 27 Dec 2026 -> Month 1: 27 Dec – 26 Jan, Month 2: 27 Jan – 26 Feb, etc.
-- Clamps end-of-month joining dates (e.g. 31st -> 28/29th in February).

create or replace function public.generate_monthly_charges(p_building uuid, p_month date)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_tenant uuid := public._require_building(p_building, array['owner','manager']);
  v_month_start date := date_trunc('month', p_month)::date;
  v_month_days integer := extract(day from (date_trunc('month', p_month) + interval '1 month - 1 day'))::integer;
  v_count integer;
begin
  insert into public.rent_charges (
    tenant_id, resident_id, admission_id, building_id, charge_type, description,
    period_start, period_end, due_date, amount, created_by
  )
  select
    v_tenant,
    a.resident_id,
    a.admission_id,
    a.building_id,
    'rent',
    'Rent ' || to_char(p.period_start, 'DD Mon') || ' – ' || to_char((p.period_start + interval '1 month - 1 day')::date, 'DD Mon YYYY'),
    p.period_start,
    (p.period_start + interval '1 month - 1 day')::date,
    p.period_start,
    ad.monthly_rent,
    auth.uid()
  from public.resident_room_assignments a
  join public.admissions ad on ad.id = a.admission_id
  cross join lateral (
    select (
      v_month_start + (least(extract(day from ad.admission_date)::integer, v_month_days) - 1)
    )::date as period_start
  ) p
  where a.building_id = p_building
    and a.end_at is null
    and ad.monthly_rent > 0
    and ad.admission_date < p.period_start
    and not exists (
      select 1
      from public.rent_charges c
      where c.admission_id = a.admission_id
        and c.charge_type = 'rent'
        and c.status <> 'cancelled'
        and c.period_start <= (p.period_start + interval '1 month - 1 day')::date
        and c.period_end >= p.period_start
    )
  on conflict do nothing;

  get diagnostics v_count = row_count;
  perform public.write_audit(
    v_tenant,
    'charges.generated',
    'building',
    p_building,
    null,
    jsonb_build_object('month', v_month_start, 'count', v_count)
  );
  return v_count;
end $$;
