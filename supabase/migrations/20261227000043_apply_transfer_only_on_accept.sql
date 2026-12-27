-- Do not change resident_room_assignments, monthly_rent, or rent_charges when a transfer/swap
-- is created. Only apply the room/bed change, rent update, and difference charge once the resident
-- accepts the invitation (and swap_date <= current_date).

alter table public.resident_room_transfers
  add column if not exists swap_group_id uuid;

-- Helper to apply an accepted transfer (or 2-way swap once both residents accept)
create or replace function public._apply_accepted_transfer(p_transfer uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_t record;
  v_p record;
  v_curr record;
  v_curr_p record;
  v_unpaid_id uuid;
  v_diff_charge_id uuid;
  v_diff numeric(12,2);
  v_rem_diff numeric(12,2);
  v_paid numeric(12,2);
begin
  select * into v_t from public.resident_room_transfers where id = p_transfer for update;
  if v_t is null or v_t.status <> 'accepted' or v_t.applied then
    return;
  end if;
  if v_t.swap_date > current_date then
    return;
  end if;

  if v_t.transfer_kind = 'transfer' then
    select * into v_curr from public.resident_room_assignments
    where resident_id = v_t.resident_id and end_at is null for update;
    if v_curr is null then return; end if;

    if exists (select 1 from public.resident_room_assignments where bed_id = v_t.to_bed_id and end_at is null) then
      raise exception 'CONFLICT: target bed is no longer available' using errcode = 'P0001';
    end if;

    update public.resident_room_assignments set end_at = now() where id = v_curr.id;
    insert into public.resident_room_assignments (
      tenant_id, resident_id, admission_id, building_id, room_id, bed_id, start_at, assigned_by
    ) values (
      v_t.tenant_id, v_t.resident_id, coalesce(v_t.admission_id, v_curr.admission_id),
      v_t.to_building_id, v_t.to_room_id, v_t.to_bed_id, now(), v_t.created_by
    );

    v_diff := coalesce(v_t.rent_difference, 0);
    v_rem_diff := v_diff * greatest(1, coalesce(v_t.remaining_months, 1));
    v_paid := coalesce(v_t.amount_paid, 0);

    if v_t.to_monthly_rent > 0 and v_t.to_monthly_rent <> v_t.from_monthly_rent and v_t.admission_id is not null then
      update public.admissions set monthly_rent = v_t.to_monthly_rent where id = v_t.admission_id;

      select id into v_unpaid_id from public.rent_charge_balances
      where admission_id = v_t.admission_id and charge_type = 'rent' and status = 'unpaid' and paid_amount = 0
      order by due_date desc limit 1;

      if v_unpaid_id is not null then
        update public.rent_charges set amount = v_t.to_monthly_rent where id = v_unpaid_id;
      elsif v_paid > 0 and v_rem_diff > 0 then
        insert into public.rent_charges (
          tenant_id, resident_id, admission_id, building_id, charge_type, description, due_date, amount, created_by
        ) values (
          v_t.tenant_id, v_t.resident_id, v_t.admission_id, v_t.to_building_id, 'rent',
          'Room transfer rent difference (' || greatest(1, coalesce(v_t.remaining_months, 1))
            || case when greatest(1, coalesce(v_t.remaining_months, 1)) = 1 then ' month' else ' months' end
            || coalesce(' until ' || to_char(v_t.paid_until, 'DD Mon YYYY'), '') || ')',
          v_t.swap_date, v_rem_diff, v_t.created_by
        ) returning id into v_diff_charge_id;
      end if;
    end if;

    update public.resident_room_transfers
    set applied = true, difference_charge_id = coalesce(v_diff_charge_id, difference_charge_id)
    where id = v_t.id;

  elsif v_t.transfer_kind = 'swap' and v_t.swap_group_id is not null then
    select * into v_p from public.resident_room_transfers
    where swap_group_id = v_t.swap_group_id and id <> v_t.id
    for update;

    -- Apply 2-way swap only once both residents have accepted
    if v_p is null or v_p.status <> 'accepted' or v_p.applied then
      return;
    end if;

    select * into v_curr from public.resident_room_assignments where resident_id = v_t.resident_id and end_at is null for update;
    select * into v_curr_p from public.resident_room_assignments where resident_id = v_p.resident_id and end_at is null for update;
    if v_curr is null or v_curr_p is null then return; end if;

    update public.resident_room_assignments set end_at = now() where id in (v_curr.id, v_curr_p.id);
    insert into public.resident_room_assignments (
      tenant_id, resident_id, admission_id, building_id, room_id, bed_id, start_at, assigned_by
    ) values (
      v_t.tenant_id, v_t.resident_id, coalesce(v_t.admission_id, v_curr.admission_id),
      v_t.to_building_id, v_t.to_room_id, v_t.to_bed_id, now(), v_t.created_by
    );
    insert into public.resident_room_assignments (
      tenant_id, resident_id, admission_id, building_id, room_id, bed_id, start_at, assigned_by
    ) values (
      v_p.tenant_id, v_p.resident_id, coalesce(v_p.admission_id, v_curr_p.admission_id),
      v_p.to_building_id, v_p.to_room_id, v_p.to_bed_id, now(), v_p.created_by
    );

    -- Apply rent & difference charge for v_t
    if v_t.to_monthly_rent > 0 and v_t.to_monthly_rent <> v_t.from_monthly_rent and v_t.admission_id is not null then
      update public.admissions set monthly_rent = v_t.to_monthly_rent where id = v_t.admission_id;
      v_rem_diff := coalesce(v_t.rent_difference, 0) * greatest(1, coalesce(v_t.remaining_months, 1));
      if coalesce(v_t.amount_paid, 0) > 0 and v_rem_diff > 0 then
        insert into public.rent_charges (
          tenant_id, resident_id, admission_id, building_id, charge_type, description, due_date, amount, created_by
        ) values (
          v_t.tenant_id, v_t.resident_id, v_t.admission_id, v_t.to_building_id, 'rent',
          'Bed swap rent difference (' || greatest(1, coalesce(v_t.remaining_months, 1))
            || case when greatest(1, coalesce(v_t.remaining_months, 1)) = 1 then ' month' else ' months' end
            || coalesce(' until ' || to_char(v_t.paid_until, 'DD Mon YYYY'), '') || ')',
          v_t.swap_date, v_rem_diff, v_t.created_by
        ) returning id into v_diff_charge_id;
        update public.resident_room_transfers set difference_charge_id = v_diff_charge_id where id = v_t.id;
      end if;
    end if;

    -- Apply rent & difference charge for v_p
    if v_p.to_monthly_rent > 0 and v_p.to_monthly_rent <> v_p.from_monthly_rent and v_p.admission_id is not null then
      update public.admissions set monthly_rent = v_p.to_monthly_rent where id = v_p.admission_id;
      v_rem_diff := coalesce(v_p.rent_difference, 0) * greatest(1, coalesce(v_p.remaining_months, 1));
      if coalesce(v_p.amount_paid, 0) > 0 and v_rem_diff > 0 then
        insert into public.rent_charges (
          tenant_id, resident_id, admission_id, building_id, charge_type, description, due_date, amount, created_by
        ) values (
          v_p.tenant_id, v_p.resident_id, v_p.admission_id, v_p.to_building_id, 'rent',
          'Bed swap rent difference (' || greatest(1, coalesce(v_p.remaining_months, 1))
            || case when greatest(1, coalesce(v_p.remaining_months, 1)) = 1 then ' month' else ' months' end
            || coalesce(' until ' || to_char(v_p.paid_until, 'DD Mon YYYY'), '') || ')',
          v_p.swap_date, v_rem_diff, v_p.created_by
        ) returning id into v_diff_charge_id;
        update public.resident_room_transfers set difference_charge_id = v_diff_charge_id where id = v_p.id;
      end if;
    end if;

    update public.resident_room_transfers set applied = true where id in (v_t.id, v_p.id);
  end if;
end $$;

create or replace function public.accept_room_transfer(p_transfer uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_t record;
begin
  perform public._uid();
  select * into v_t from public.resident_room_transfers where id = p_transfer for update;
  if v_t is null or v_t.resident_id not in (select public.my_resident_ids()) then
    raise exception 'NOT_FOUND: transfer record not found' using errcode = 'P0001';
  end if;
  if v_t.status = 'rejected' then
    raise exception 'CONFLICT: transfer has already been rejected' using errcode = 'P0001';
  end if;
  if v_t.status = 'pending_acceptance' then
    update public.resident_room_transfers
    set status = 'accepted', accepted_at = now()
    where id = p_transfer;
  end if;

  perform public._trusted();
  perform public._apply_accepted_transfer(p_transfer);

  perform public.write_audit(
    v_t.tenant_id,
    'resident.transfer_accepted',
    'resident_room_transfer',
    p_transfer,
    null,
    jsonb_build_object('resident_id', v_t.resident_id)
  );
end $$;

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

  -- Only revert if the transfer was already applied
  if v_t.applied then
    v_from_bldg := v_t.from_building_id;
    v_from_room := v_t.from_room_id;
    v_from_bed := v_t.from_bed_id;
    v_adm_id := v_t.admission_id;

    if v_from_bed is null then
      select building_id, room_id, bed_id, admission_id into v_prev_assign
      from public.resident_room_assignments
      where resident_id = v_t.resident_id and end_at is not null
      order by end_at desc limit 1;
      if v_prev_assign is not null then
        v_from_bldg := v_prev_assign.building_id;
        v_from_room := v_prev_assign.room_id;
        v_from_bed := v_prev_assign.bed_id;
        v_adm_id := coalesce(v_adm_id, v_prev_assign.admission_id);
      end if;
    end if;

    if v_adm_id is null then
      select id into v_adm_id from public.admissions
      where resident_id = v_t.resident_id and status = 'approved'
      order by created_at desc limit 1;
    end if;

    if v_from_bed is not null and v_from_room is not null and v_from_bldg is not null then
      select * into v_curr_assign from public.resident_room_assignments
      where resident_id = v_t.resident_id and end_at is null for update;
      if v_curr_assign is not null and v_curr_assign.bed_id <> v_from_bed then
        if not exists (select 1 from public.resident_room_assignments where bed_id = v_from_bed and end_at is null) then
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

    if v_adm_id is not null and v_t.from_monthly_rent > 0 then
      update public.admissions set monthly_rent = v_t.from_monthly_rent where id = v_adm_id;
    end if;

    if v_t.difference_charge_id is not null then
      update public.rent_charges set status = 'cancelled'
      where id = v_t.difference_charge_id and status = 'unpaid';
    elsif v_adm_id is not null then
      update public.rent_charges set status = 'cancelled'
      where admission_id = v_adm_id and charge_type = 'rent' and status = 'unpaid'
        and (description like 'Room transfer rent difference%' or description like 'Bed swap rent difference%');
    end if;
  end if;

  update public.resident_room_transfers
  set status = 'rejected', rejection_reason = v_reason, rejected_at = now()
  where id = p_transfer;

  -- If this is a 2-way swap, also cancel the partner's unapplied invitation
  if v_t.swap_group_id is not null then
    update public.resident_room_transfers
    set status = 'rejected', rejection_reason = 'Swap declined by partner resident', rejected_at = now()
    where swap_group_id = v_t.swap_group_id and id <> p_transfer and applied = false and status <> 'rejected';
  end if;

  perform public.write_audit(
    v_t.tenant_id,
    'resident.transfer_rejected',
    'resident_room_transfer',
    p_transfer,
    null,
    jsonb_build_object('resident_id', v_t.resident_id, 'reason', v_reason)
  );
end $$;

-- Update transfer_resident_bed: create pending_acceptance invitation only (no room/rent change until accepted)
create or replace function public.transfer_resident_bed(
  p_resident uuid,
  p_new_bed uuid,
  p_new_rent numeric default null,
  p_notes text default null,
  p_swap_date date default current_date
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_assign record;
  v_adm record;
  v_old_bldg text;
  v_old_room text;
  v_old_bed text;
  v_bed record;
  v_room record;
  v_new_bldg text;
  v_tenant uuid;
  v_old_rent numeric(12,2);
  v_effective_new_rent numeric(12,2);
  v_diff numeric(12,2);
  v_paid_charges numeric(12,2) := 0;
  v_adv numeric(12,2) := 0;
  v_paid numeric(12,2) := 0;
  v_paid_until date;
  v_rem_months integer := 1;
  v_rem_diff numeric(12,2);
  v_next_due numeric(12,2);
  v_swap_date date := coalesce(p_swap_date, current_date);
  v_age interval;
begin
  select a.* into v_assign from public.resident_room_assignments a
  where a.resident_id = p_resident and a.end_at is null;
  if v_assign is null then
    raise exception 'NOT_FOUND: active resident room assignment not found' using errcode = 'P0001';
  end if;

  if not public.can_access_building(v_assign.tenant_id, v_assign.building_id, array['owner','manager']) then
    raise exception 'FORBIDDEN: access denied' using errcode = 'P0001';
  end if;

  select * into v_bed from public.beds where id = p_new_bed and status = 'active' for update;
  if v_bed is null then
    raise exception 'NOT_FOUND: target bed not found or inactive' using errcode = 'P0001';
  end if;

  if exists (select 1 from public.resident_room_assignments where bed_id = p_new_bed and end_at is null) then
    raise exception 'CONFLICT: target bed is already occupied' using errcode = 'P0001';
  end if;

  select * into v_room from public.rooms where id = v_bed.room_id;
  select * into v_adm from public.admissions where id = v_assign.admission_id;
  select name into v_old_bldg from public.buildings where id = v_assign.building_id;
  select room_number into v_old_room from public.rooms where id = v_assign.room_id;
  select bed_label into v_old_bed from public.beds where id = v_assign.bed_id;
  select name into v_new_bldg from public.buildings where id = v_bed.building_id;

  v_tenant := v_assign.tenant_id;
  v_old_rent := coalesce(v_adm.monthly_rent, 0);
  v_effective_new_rent := case when p_new_rent is not null and p_new_rent > 0 then p_new_rent else v_old_rent end;
  v_diff := v_effective_new_rent - v_old_rent;

  select coalesce(sum(cb.paid_amount), 0) into v_paid_charges
  from public.rent_charge_balances cb
  where cb.admission_id = v_assign.admission_id
    and cb.charge_type = 'rent'
    and cb.status <> 'cancelled';

  v_adv := public._unallocated_rent_advance(p_resident);
  v_paid := v_paid_charges + v_adv;

  v_paid_until := public._derive_paid_until(v_assign.admission_id, v_old_rent);
  if v_paid_until is not null and v_paid_until > v_swap_date then
    v_age := age(v_paid_until, v_swap_date);
    v_rem_months := greatest(
      1,
      extract(year from v_age)::integer * 12
        + extract(month from v_age)::integer
        + case when extract(day from v_age)::integer >= 15 then 1 else 0 end
    );
  end if;

  v_rem_diff := v_diff * v_rem_months;
  if v_paid > 0 and v_rem_diff > 0 then
    v_next_due := v_rem_diff;
  elsif v_paid > 0 and v_rem_diff < 0 then
    v_next_due := greatest(0, v_effective_new_rent + v_rem_diff);
  else
    v_next_due := v_effective_new_rent;
  end if;

  perform public._trusted();

  insert into public.resident_room_transfers (
    tenant_id, resident_id, admission_id, transfer_kind,
    from_building_id, from_room_id, from_bed_id,
    from_building_name, from_room_number, from_bed_label, from_monthly_rent,
    to_building_id, to_room_id, to_bed_id,
    to_building_name, to_room_number, to_bed_label, to_monthly_rent,
    rent_difference, deposit_amount, amount_paid, next_due_amount,
    paid_until, remaining_months, swap_date, applied, notes, status, created_by
  ) values (
    v_tenant, p_resident, v_assign.admission_id, 'transfer',
    v_assign.building_id, v_assign.room_id, v_assign.bed_id,
    v_old_bldg, v_old_room, v_old_bed, v_old_rent,
    v_bed.building_id, v_room.id, p_new_bed,
    v_new_bldg, v_room.room_number, v_bed.bed_label, v_effective_new_rent,
    v_diff, coalesce(v_adm.security_deposit, 0), v_paid, v_next_due,
    v_paid_until, v_rem_months, v_swap_date, false, nullif(trim(p_notes), ''), 'pending_acceptance', auth.uid()
  );

  perform public.write_audit(
    v_tenant,
    'resident.transfer_invited',
    'resident',
    p_resident,
    jsonb_build_object('old_bed_id', v_assign.bed_id, 'old_room_id', v_assign.room_id, 'old_rent', v_old_rent),
    jsonb_build_object('new_bed_id', p_new_bed, 'new_room_id', v_room.id, 'new_rent', v_effective_new_rent, 'swap_date', v_swap_date, 'remaining_months', v_rem_months, 'notes', p_notes)
  );

  return jsonb_build_object(
    'ok', true,
    'resident_id', p_resident,
    'pending_acceptance', true,
    'room_number', v_room.room_number,
    'bed_label', v_bed.bed_label
  );
end $$;

-- Update swap_resident_beds: create pending_acceptance invitations only (no room/rent change until accepted)
create or replace function public.swap_resident_beds(
  p_resident_a uuid,
  p_resident_b uuid,
  p_notes text default null,
  p_new_rent_a numeric default null,
  p_new_rent_b numeric default null,
  p_swap_date date default current_date
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_assign_a record;
  v_assign_b record;
  v_adm_a record;
  v_adm_b record;
  v_bldg_a text; v_room_a text; v_bed_a text; v_room_rent_a numeric(12,2);
  v_bldg_b text; v_room_b text; v_bed_b text; v_room_rent_b numeric(12,2);
  v_old_rent_a numeric(12,2); v_new_rent_a numeric(12,2); v_diff_a numeric(12,2); v_paid_a numeric(12,2); v_next_due_a numeric(12,2);
  v_old_rent_b numeric(12,2); v_new_rent_b numeric(12,2); v_diff_b numeric(12,2); v_paid_b numeric(12,2); v_next_due_b numeric(12,2);
  v_paid_until_a date; v_rem_months_a integer := 1; v_rem_diff_a numeric(12,2); v_age_a interval;
  v_paid_until_b date; v_rem_months_b integer := 1; v_rem_diff_b numeric(12,2); v_age_b interval;
  v_swap_date date := coalesce(p_swap_date, current_date);
  v_group_id uuid := gen_random_uuid();
  v_tenant uuid;
begin
  select a.* into v_assign_a from public.resident_room_assignments a
  where a.resident_id = p_resident_a and a.end_at is null;
  if v_assign_a is null then
    raise exception 'NOT_FOUND: active assignment not found for resident A' using errcode = 'P0001';
  end if;

  select a.* into v_assign_b from public.resident_room_assignments a
  where a.resident_id = p_resident_b and a.end_at is null;
  if v_assign_b is null then
    raise exception 'NOT_FOUND: active assignment not found for resident B' using errcode = 'P0001';
  end if;

  if v_assign_a.tenant_id <> v_assign_b.tenant_id then
    raise exception 'CONFLICT: residents must belong to the same tenant' using errcode = 'P0001';
  end if;

  v_tenant := v_assign_a.tenant_id;
  if not public.can_access_building(v_tenant, v_assign_a.building_id, array['owner','manager']) or
     not public.can_access_building(v_tenant, v_assign_b.building_id, array['owner','manager']) then
    raise exception 'FORBIDDEN: access denied' using errcode = 'P0001';
  end if;

  select * into v_adm_a from public.admissions where id = v_assign_a.admission_id;
  select * into v_adm_b from public.admissions where id = v_assign_b.admission_id;
  select name into v_bldg_a from public.buildings where id = v_assign_a.building_id;
  select room_number, monthly_rent into v_room_a, v_room_rent_a from public.rooms where id = v_assign_a.room_id;
  select bed_label into v_bed_a from public.beds where id = v_assign_a.bed_id;
  select name into v_bldg_b from public.buildings where id = v_assign_b.building_id;
  select room_number, monthly_rent into v_room_b, v_room_rent_b from public.rooms where id = v_assign_b.room_id;
  select bed_label into v_bed_b from public.beds where id = v_assign_b.bed_id;

  v_old_rent_a := coalesce(v_adm_a.monthly_rent, 0);
  v_new_rent_a := coalesce(nullif(p_new_rent_a, 0), nullif(v_room_rent_b, 0), v_old_rent_a);
  v_diff_a := v_new_rent_a - v_old_rent_a;

  v_old_rent_b := coalesce(v_adm_b.monthly_rent, 0);
  v_new_rent_b := coalesce(nullif(p_new_rent_b, 0), nullif(v_room_rent_a, 0), v_old_rent_b);
  v_diff_b := v_new_rent_b - v_old_rent_b;

  select coalesce(sum(cb.paid_amount), 0) into v_paid_a
  from public.rent_charge_balances cb
  where cb.admission_id = v_assign_a.admission_id and cb.charge_type = 'rent' and cb.status <> 'cancelled';
  v_paid_a := v_paid_a + public._unallocated_rent_advance(p_resident_a);

  select coalesce(sum(cb.paid_amount), 0) into v_paid_b
  from public.rent_charge_balances cb
  where cb.admission_id = v_assign_b.admission_id and cb.charge_type = 'rent' and cb.status <> 'cancelled';
  v_paid_b := v_paid_b + public._unallocated_rent_advance(p_resident_b);

  v_paid_until_a := public._derive_paid_until(v_assign_a.admission_id, v_old_rent_a);
  if v_paid_until_a is not null and v_paid_until_a > v_swap_date then
    v_age_a := age(v_paid_until_a, v_swap_date);
    v_rem_months_a := greatest(
      1,
      extract(year from v_age_a)::integer * 12
        + extract(month from v_age_a)::integer
        + case when extract(day from v_age_a)::integer >= 15 then 1 else 0 end
    );
  end if;
  v_rem_diff_a := v_diff_a * v_rem_months_a;
  if v_paid_a > 0 and v_rem_diff_a > 0 then v_next_due_a := v_rem_diff_a;
  elsif v_paid_a > 0 and v_rem_diff_a < 0 then v_next_due_a := greatest(0, v_new_rent_a + v_rem_diff_a);
  else v_next_due_a := v_new_rent_a;
  end if;

  v_paid_until_b := public._derive_paid_until(v_assign_b.admission_id, v_old_rent_b);
  if v_paid_until_b is not null and v_paid_until_b > v_swap_date then
    v_age_b := age(v_paid_until_b, v_swap_date);
    v_rem_months_b := greatest(
      1,
      extract(year from v_age_b)::integer * 12
        + extract(month from v_age_b)::integer
        + case when extract(day from v_age_b)::integer >= 15 then 1 else 0 end
    );
  end if;
  v_rem_diff_b := v_diff_b * v_rem_months_b;
  if v_paid_b > 0 and v_rem_diff_b > 0 then v_next_due_b := v_rem_diff_b;
  elsif v_paid_b > 0 and v_rem_diff_b < 0 then v_next_due_b := greatest(0, v_new_rent_b + v_rem_diff_b);
  else v_next_due_b := v_new_rent_b;
  end if;

  perform public._trusted();

  insert into public.resident_room_transfers (
    tenant_id, resident_id, admission_id, transfer_kind, swap_group_id,
    from_building_id, from_room_id, from_bed_id,
    from_building_name, from_room_number, from_bed_label, from_monthly_rent,
    to_building_id, to_room_id, to_bed_id,
    to_building_name, to_room_number, to_bed_label, to_monthly_rent,
    rent_difference, deposit_amount, amount_paid, next_due_amount,
    paid_until, remaining_months, swap_date, applied, notes, status, created_by
  ) values
  (
    v_tenant, p_resident_a, v_assign_a.admission_id, 'swap', v_group_id,
    v_assign_a.building_id, v_assign_a.room_id, v_assign_a.bed_id,
    v_bldg_a, v_room_a, v_bed_a, v_old_rent_a,
    v_assign_b.building_id, v_assign_b.room_id, v_assign_b.bed_id,
    v_bldg_b, v_room_b, v_bed_b, v_new_rent_a,
    v_diff_a, coalesce(v_adm_a.security_deposit, 0), v_paid_a, v_next_due_a,
    v_paid_until_a, v_rem_months_a, v_swap_date, false, nullif(trim(p_notes), ''), 'pending_acceptance', auth.uid()
  ),
  (
    v_tenant, p_resident_b, v_assign_b.admission_id, 'swap', v_group_id,
    v_assign_b.building_id, v_assign_b.room_id, v_assign_b.bed_id,
    v_bldg_b, v_room_b, v_bed_b, v_old_rent_b,
    v_assign_a.building_id, v_assign_a.room_id, v_assign_a.bed_id,
    v_bldg_a, v_room_a, v_bed_a, v_new_rent_b,
    v_diff_b, coalesce(v_adm_b.security_deposit, 0), v_paid_b, v_next_due_b,
    v_paid_until_b, v_rem_months_b, v_swap_date, false, nullif(trim(p_notes), ''), 'pending_acceptance', auth.uid()
  );

  perform public.write_audit(
    v_tenant,
    'resident.swap_invited',
    'resident',
    p_resident_a,
    jsonb_build_object('resident_a', p_resident_a, 'bed_a', v_assign_a.bed_id, 'rent_a', v_old_rent_a),
    jsonb_build_object('resident_b', p_resident_b, 'bed_b', v_assign_b.bed_id, 'rent_b', v_old_rent_b, 'swap_date', v_swap_date, 'notes', p_notes)
  );

  return jsonb_build_object('ok', true, 'resident_a', p_resident_a, 'resident_b', p_resident_b, 'pending_acceptance', true);
end $$;
