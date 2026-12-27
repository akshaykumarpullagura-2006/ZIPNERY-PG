-- Make reject_room_transfer() fall back to the resident's previous assignment, active admission,
-- and any unpaid transfer/swap rent-difference charge even when older transfer rows lack those IDs.
-- Also clean up any already-rejected transfers whose room/rent/charge were not yet reverted.

create or replace function public.reject_room_transfer(
  p_transfer uuid,
  p_reason text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_t record;
  v_curr_assign record;
  v_prev_assign record;
  v_from_bldg uuid;
  v_from_room uuid;
  v_from_bed uuid;
  v_adm_id uuid;
  v_reason text := nullif(trim(p_reason), '');
begin
  perform public._uid();
  if v_reason is null or length(v_reason) < 3 then
    raise exception 'VALIDATION_ERROR: please enter a reason for rejection' using errcode = 'P0001';
  end if;

  select * into v_t from public.resident_room_transfers where id = p_transfer for update;
  if v_t is null or v_t.resident_id not in (select public.my_resident_ids()) then
    raise exception 'NOT_FOUND: transfer record not found' using errcode = 'P0001';
  end if;
  if v_t.status <> 'pending_acceptance' then
    raise exception 'CONFLICT: transfer has already been %', v_t.status using errcode = 'P0001';
  end if;

  perform public._trusted();

  v_from_bldg := v_t.from_building_id;
  v_from_room := v_t.from_room_id;
  v_from_bed := v_t.from_bed_id;
  v_adm_id := v_t.admission_id;

  if v_from_bed is null then
    select building_id, room_id, bed_id, admission_id into v_prev_assign
    from public.resident_room_assignments
    where resident_id = v_t.resident_id and end_at is not null
    order by end_at desc
    limit 1;
    if v_prev_assign is not null then
      v_from_bldg := v_prev_assign.building_id;
      v_from_room := v_prev_assign.room_id;
      v_from_bed := v_prev_assign.bed_id;
      v_adm_id := coalesce(v_adm_id, v_prev_assign.admission_id);
    end if;
  end if;

  if v_adm_id is null then
    select id into v_adm_id
    from public.admissions
    where resident_id = v_t.resident_id and status = 'approved'
    order by created_at desc
    limit 1;
  end if;

  -- 1. Move the resident back to their previous bed (if currently on a different bed and previous bed is vacant)
  if v_t.applied and v_from_bed is not null and v_from_room is not null and v_from_bldg is not null then
    select * into v_curr_assign from public.resident_room_assignments
    where resident_id = v_t.resident_id and end_at is null
    for update;

    if v_curr_assign is not null and v_curr_assign.bed_id <> v_from_bed then
      if not exists (
        select 1 from public.resident_room_assignments
        where bed_id = v_from_bed and end_at is null
      ) then
        update public.resident_room_assignments set end_at = now() where id = v_curr_assign.id;
        insert into public.resident_room_assignments (
          tenant_id, resident_id, admission_id, building_id, room_id, bed_id, start_at, assigned_by
        ) values (
          v_t.tenant_id, v_t.resident_id, coalesce(v_adm_id, v_curr_assign.admission_id),
          v_from_bldg, v_from_room, v_from_bed, now(), auth.uid()
        );
      end if;
    end if;
  end if;

  -- 2. Revert monthly_rent on the admission back to from_monthly_rent
  if v_adm_id is not null and v_t.from_monthly_rent > 0 then
    update public.admissions
    set monthly_rent = v_t.from_monthly_rent
    where id = v_adm_id;
  end if;

  -- 3. Cancel any rent-difference charge created for this transfer
  if v_t.difference_charge_id is not null then
    update public.rent_charges
    set status = 'cancelled'
    where id = v_t.difference_charge_id and status = 'unpaid';
  elsif v_adm_id is not null then
    update public.rent_charges
    set status = 'cancelled'
    where admission_id = v_adm_id
      and charge_type = 'rent'
      and status = 'unpaid'
      and (description like 'Room transfer rent difference%' or description like 'Bed swap rent difference%');
  end if;

  -- 4. Mark transfer as rejected with reason
  update public.resident_room_transfers
  set
    status = 'rejected',
    rejection_reason = v_reason,
    rejected_at = now()
  where id = p_transfer;

  perform public.write_audit(
    v_t.tenant_id,
    'resident.transfer_rejected',
    'resident_room_transfer',
    p_transfer,
    null,
    jsonb_build_object('resident_id', v_t.resident_id, 'reason', v_reason)
  );
end $$;

-- One-time cleanup for already-rejected transfer e710ba14-f5f8-4ad3-b594-836c62e9e5d8 (if present)
do $$
declare
  v_t record;
  v_curr record;
  v_prev record;
begin
  perform public._trusted();
  for v_t in
    select * from public.resident_room_transfers where status = 'rejected' and applied = true
  loop
    select * into v_curr from public.resident_room_assignments where resident_id = v_t.resident_id and end_at is null;
    select * into v_prev from public.resident_room_assignments where resident_id = v_t.resident_id and end_at is not null order by end_at desc limit 1;
    if v_curr is not null and v_prev is not null and v_curr.bed_id <> v_prev.bed_id then
      if not exists (select 1 from public.resident_room_assignments where bed_id = v_prev.bed_id and end_at is null) then
        update public.resident_room_assignments set end_at = now() where id = v_curr.id;
        insert into public.resident_room_assignments (
          tenant_id, resident_id, admission_id, building_id, room_id, bed_id, start_at, assigned_by
        ) values (
          v_t.tenant_id, v_t.resident_id, v_prev.admission_id, v_prev.building_id, v_prev.room_id, v_prev.bed_id, now(), v_curr.assigned_by
        );
      end if;
    end if;
    if v_t.from_monthly_rent > 0 then
      update public.admissions set monthly_rent = v_t.from_monthly_rent
      where resident_id = v_t.resident_id and status = 'approved';
    end if;
    update public.rent_charges
    set status = 'cancelled'
    where resident_id = v_t.resident_id
      and charge_type = 'rent'
      and status = 'unpaid'
      and (description like 'Room transfer rent difference%' or description like 'Bed swap rent difference%');
  end loop;
end $$;
