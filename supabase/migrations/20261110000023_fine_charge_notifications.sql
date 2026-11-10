-- Migration 23: Send notification to resident when a fine or charge is added.

create or replace function public.add_charge(p_resident uuid, p_type text, p_description text, p_amount numeric, p_due date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_a record; v_id uuid;
begin
  select a.*, r.user_id into v_a
  from public.resident_room_assignments a
  join public.residents r on r.id = a.resident_id
  where a.resident_id = p_resident and a.end_at is null;

  if v_a is null or not public.can_access_building(v_a.tenant_id, v_a.building_id, array['owner','manager']) then
    raise exception 'NOT_FOUND: active resident not found' using errcode = 'P0001'; end if;
  if p_type not in ('utility','meal','late_fee','other') then raise exception 'VALIDATION_ERROR: invalid charge type' using errcode = 'P0001'; end if;
  if coalesce(p_amount, 0) <= 0 then raise exception 'VALIDATION_ERROR: amount must be greater than zero' using errcode = 'P0001'; end if;

  insert into public.rent_charges (tenant_id, resident_id, admission_id, building_id, charge_type, description, due_date, amount, created_by)
  values (v_a.tenant_id, p_resident, v_a.admission_id, v_a.building_id, p_type, p_description, coalesce(p_due, current_date), p_amount, auth.uid())
  returning id into v_id;

  perform public.write_audit(v_a.tenant_id, 'charge.created', 'rent_charge', v_id);

  if v_a.user_id is not null then
    perform public._notify(
      v_a.tenant_id,
      v_a.user_id,
      'charge',
      case when p_type = 'late_fee' then '⚠️ Fine Imposed: ' || trim(p_description) else 'New Charge: ' || trim(p_description) end,
      '₹' || p_amount || ' due by ' || to_char(coalesce(p_due, current_date), 'DD Mon YYYY'),
      'charge',
      v_id
    );
  end if;

  return v_id;
end $$;

grant execute on function public.add_charge(uuid, text, text, numeric, date) to authenticated;

