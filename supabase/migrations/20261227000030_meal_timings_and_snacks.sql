-- Add configurable serving timings for breakfast, lunch, dinner, and optional snacks.
-- Allows owners to configure default meal times and toggle snacks on/off.
-- Updates meal_menus and meal_availability constraints and meal RPCs to support 'snacks'.

alter table public.meal_settings
  add column if not exists breakfast_start time not null default '07:00',
  add column if not exists breakfast_end time not null default '09:00',
  add column if not exists lunch_start time not null default '12:00',
  add column if not exists lunch_end time not null default '14:00',
  add column if not exists snacks_enabled boolean not null default false,
  add column if not exists snacks_start time not null default '16:30',
  add column if not exists snacks_end time not null default '18:00',
  add column if not exists snacks_cutoff time not null default '15:00',
  add column if not exists dinner_start time not null default '19:00',
  add column if not exists dinner_end time not null default '21:00';

grant select on public.meal_settings to authenticated;
grant update (
  breakfast_start, breakfast_end,
  lunch_start, lunch_end,
  snacks_enabled, snacks_start, snacks_end, snacks_cutoff,
  dinner_start, dinner_end
) on public.meal_settings to authenticated;

alter table public.meal_menus drop constraint if exists meal_menus_meal_type_check;
alter table public.meal_menus add constraint meal_menus_meal_type_check
  check (meal_type in ('breakfast', 'lunch', 'snacks', 'dinner'));

alter table public.meal_availability drop constraint if exists meal_availability_meal_type_check;
alter table public.meal_availability add constraint meal_availability_meal_type_check
  check (meal_type in ('breakfast', 'lunch', 'snacks', 'dinner'));

-- Owner RPC to update default meal serving timings & optional snacks toggle
create or replace function public.update_meal_timings(
  p_tenant uuid,
  p_breakfast_start time,
  p_breakfast_end time,
  p_lunch_start time,
  p_lunch_end time,
  p_dinner_start time,
  p_dinner_end time,
  p_snacks_enabled boolean default false,
  p_snacks_start time default '16:30',
  p_snacks_end time default '18:00'
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_tenant_role(p_tenant, array['owner']) then
    raise exception 'FORBIDDEN: only the PG owner can update meal timings' using errcode = 'P0001';
  end if;
  if p_breakfast_end <= p_breakfast_start
     or p_lunch_end <= p_lunch_start
     or p_dinner_end <= p_dinner_start
     or (p_snacks_enabled and p_snacks_end <= p_snacks_start) then
    raise exception 'VALIDATION_ERROR: end time must be after start time' using errcode = 'P0001';
  end if;

  insert into public.meal_settings (
    tenant_id,
    breakfast_start, breakfast_end,
    lunch_start, lunch_end,
    snacks_enabled, snacks_start, snacks_end,
    dinner_start, dinner_end
  ) values (
    p_tenant,
    p_breakfast_start, p_breakfast_end,
    p_lunch_start, p_lunch_end,
    coalesce(p_snacks_enabled, false), coalesce(p_snacks_start, '16:30'::time), coalesce(p_snacks_end, '18:00'::time),
    p_dinner_start, p_dinner_end
  )
  on conflict (tenant_id) do update set
    breakfast_start = excluded.breakfast_start,
    breakfast_end = excluded.breakfast_end,
    lunch_start = excluded.lunch_start,
    lunch_end = excluded.lunch_end,
    snacks_enabled = excluded.snacks_enabled,
    snacks_start = excluded.snacks_start,
    snacks_end = excluded.snacks_end,
    dinner_start = excluded.dinner_start,
    dinner_end = excluded.dinner_end;
end $$;

grant execute on function public.update_meal_timings(uuid, time, time, time, time, time, time, boolean, time, time) to authenticated;

-- Update upsert_meal_menu to allow 'snacks'
create or replace function public.upsert_meal_menu(
  p_building uuid, p_date date, p_meal_type text, p_items text,
  p_serving_start time, p_serving_end time, p_change_reason text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid := public._require_building(p_building, array['owner','manager','chef']); v_old record; v_id uuid;
begin
  if p_meal_type not in ('breakfast','lunch','snacks','dinner') then
    raise exception 'VALIDATION_ERROR: invalid meal' using errcode = 'P0001';
  end if;
  if coalesce(length(trim(p_items)), 0) = 0 then
    raise exception 'VALIDATION_ERROR: menu items are required' using errcode = 'P0001';
  end if;
  select * into v_old from public.meal_menus where building_id = p_building and meal_date = p_date and meal_type = p_meal_type;
  if v_old.id is not null and p_date < public._tenant_today(v_tenant) then
    raise exception 'CONFLICT: past menus cannot be edited' using errcode = 'P0001';
  end if;
  insert into public.meal_menus (
    tenant_id, building_id, meal_date, meal_type, items, serving_start, serving_end, status,
    change_reason, published_by, published_at
  )
  values (
    v_tenant, p_building, p_date, p_meal_type, trim(p_items), p_serving_start, p_serving_end, 'published',
    null, auth.uid(), now()
  )
  on conflict (building_id, meal_date, meal_type) do update
    set items = excluded.items, serving_start = excluded.serving_start, serving_end = excluded.serving_end,
        change_reason = p_change_reason, status = 'published', published_by = auth.uid(), published_at = now()
  returning id into v_id;

  if v_old.id is not null and v_old.items <> trim(p_items) and p_date <= public._tenant_today(v_tenant) + 1 then
    perform public._notify_building_residents(
      v_tenant, p_building, 'menu',
      'Menu updated: ' || initcap(p_meal_type) || ' ' || to_char(p_date, 'DD Mon'),
      v_old.items || ' → ' || trim(p_items) || coalesce(' (' || p_change_reason || ')', '')
    );
  end if;
  return v_id;
end $$;

-- Update set_meal_availability to support 'snacks'
create or replace function public.set_meal_availability(p_date date, p_meal_type text, p_unavailable boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_a record; v_cut time; v_tz text; v_now timestamp;
begin
  perform public._uid();
  select a.* into v_a from public.resident_room_assignments a
    where a.end_at is null and a.resident_id in (select public.my_resident_ids()) limit 1;
  if v_a is null then raise exception 'FORBIDDEN: only active residents can update meals' using errcode = 'P0001'; end if;
  select timezone into v_tz from public.tenants where id = v_a.tenant_id;
  select case p_meal_type
    when 'breakfast' then breakfast_cutoff
    when 'lunch' then lunch_cutoff
    when 'snacks' then snacks_cutoff
    when 'dinner' then dinner_cutoff
  end into v_cut from public.meal_settings where tenant_id = v_a.tenant_id;
  if v_cut is null then raise exception 'VALIDATION_ERROR: invalid meal' using errcode = 'P0001'; end if;
  v_now := now() at time zone v_tz;
  if v_now >= (p_date + v_cut) then
    raise exception 'BUSINESS_RULE_VIOLATION: cutoff (% ) has passed for this meal', to_char(v_cut, 'HH12:MI AM') using errcode = 'P0001';
  end if;
  if p_date > v_now::date + 7 then raise exception 'VALIDATION_ERROR: you can only plan up to 7 days ahead' using errcode = 'P0001'; end if;
  insert into public.meal_availability (tenant_id, building_id, resident_id, meal_date, meal_type, is_unavailable)
  values (v_a.tenant_id, v_a.building_id, v_a.resident_id, p_date, p_meal_type, p_unavailable)
  on conflict (resident_id, meal_date, meal_type) do update set is_unavailable = excluded.is_unavailable, updated_at = now();
end $$;

-- Update meal_count_summary to include 'snacks' when snacks_enabled is true
create or replace function public.meal_count_summary(p_building uuid, p_date date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_tenant uuid := public._require_building(p_building, array['owner','manager','chef']);
  v_total integer;
  v_snacks boolean := false;
begin
  select coalesce(snacks_enabled, false) into v_snacks from public.meal_settings where tenant_id = v_tenant;
  select count(*) into v_total from public.resident_room_assignments a
    join public.admissions ad on ad.id = a.admission_id
    where a.building_id = p_building and a.end_at is null and ad.mess_included
      and a.start_at::date <= p_date;
  return jsonb_build_object('date', p_date, 'total_residents', v_total, 'meals', (
    select jsonb_agg(jsonb_build_object(
      'meal_type', mt.meal_type,
      'menu', (select jsonb_build_object('id', m.id, 'items', m.items, 'serving_start', m.serving_start, 'serving_end', m.serving_end)
               from public.meal_menus m where m.building_id = p_building and m.meal_date = p_date and m.meal_type = mt.meal_type),
      'not_eating', (select count(*) from public.meal_availability ma
                     join public.resident_room_assignments a on a.resident_id = ma.resident_id and a.end_at is null and a.building_id = p_building
                     where ma.building_id = p_building and ma.meal_date = p_date and ma.meal_type = mt.meal_type and ma.is_unavailable),
      'unavailable', coalesce((select jsonb_agg(jsonb_build_object('name', r.full_name, 'room', rm.room_number, 'bed', bd.bed_label,
                                                                  'marked_at', ma.updated_at) order by ma.updated_at)
                     from public.meal_availability ma
                     join public.residents r on r.id = ma.resident_id
                     join public.resident_room_assignments a on a.resident_id = ma.resident_id and a.end_at is null and a.building_id = p_building
                     join public.rooms rm on rm.id = a.room_id join public.beds bd on bd.id = a.bed_id
                     where ma.building_id = p_building and ma.meal_date = p_date and ma.meal_type = mt.meal_type and ma.is_unavailable), '[]'::jsonb),
      'report', (select jsonb_build_object('id', k.id, 'actual', k.actual_meal_count, 'submitted_at', k.submitted_at)
                 from public.kitchen_daily_reports k where k.building_id = p_building and k.report_date = p_date and k.meal_type = mt.meal_type)
    ) order by mt.ord)
    from (values ('breakfast', 1), ('lunch', 2), ('snacks', 3), ('dinner', 4)) as mt(meal_type, ord)
    where mt.meal_type <> 'snacks' or v_snacks));
end $$;
