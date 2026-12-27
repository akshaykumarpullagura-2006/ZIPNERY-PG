-- 1. Include unallocated advance payments when computing paid_until & amount_paid so
--    prepaid multi-month advance balances (e.g. 1 month billed + ₹35,000 advance = 6 months
--    paid until 17 Jun 2027) calculate exact remaining months (e.g. 5 * ₹1,000 = ₹5,000).
-- 2. When swap_date > current_date, keep the resident in their current PG/room/bed until
--    swap_date arrives, then apply the bed move automatically.

alter table public.resident_room_transfers
  add column if not exists to_building_id uuid references public.buildings(id),
  add column if not exists to_room_id uuid references public.rooms(id),
  add column if not exists to_bed_id uuid references public.beds(id),
  add column if not exists admission_id uuid references public.admissions(id),
  add column if not exists applied boolean not null default true;

create or replace function public._unallocated_rent_advance(p_resident uuid)
returns numeric language sql stable security definer set search_path = '' as $$
  select greatest(
    0,
    coalesce((
      select sum(pt.amount)
      from public.payment_transactions pt
      where pt.resident_id = p_resident and pt.status = 'confirmed'
    ), 0)
    - coalesce((
      select sum(pa.allocated_amount)
      from public.payment_allocations pa
      join public.payment_transactions pt on pt.id = pa.payment_transaction_id
      where pt.resident_id = p_resident and pt.status = 'confirmed'
    ), 0)
  )::numeric(12,2);
$$;

create or replace function public._derive_paid_until(
  p_admission uuid,
  p_old_rent numeric
) returns date language plpgsql stable security definer set search_path = '' as $$
declare
  v_rc record;
  v_res_id uuid;
  v_start date;
  v_months integer := 1;
  v_adv numeric(12,2) := 0;
  v_adv_months integer := 0;
  v_base_until date;
  v_match text[];
begin
  select resident_id into v_res_id from public.admissions where id = p_admission;

  select period_end, due_date, description, amount into v_rc
  from public.rent_charges
  where admission_id = p_admission
    and charge_type = 'rent'
    and status = 'paid'
  order by coalesce(period_end, due_date) desc, created_at desc
  limit 1;

  if v_rc is not null then
    if v_rc.period_end is not null then
      v_base_until := (v_rc.period_end + 1)::date;
    else
      v_match := regexp_match(coalesce(v_rc.description, ''), 'Joining:\s*(\d{4}-\d{2}-\d{2})');
      if v_match is not null then
        v_start := v_match[1]::date;
      else
        v_start := v_rc.due_date;
      end if;

      if v_start is not null then
        v_match := regexp_match(coalesce(v_rc.description, ''), '(\d+)\s+months?');
        if v_match is not null then
          v_months := greatest(1, v_match[1]::integer);
        elsif coalesce(p_old_rent, 0) > 0 and v_rc.amount > p_old_rent then
          v_months := greatest(1, round(v_rc.amount / p_old_rent)::integer);
        end if;
        v_base_until := (v_start + (v_months || ' months')::interval)::date;
      end if;
    end if;
  end if;

  if v_res_id is not null and coalesce(p_old_rent, 0) > 0 then
    v_adv := public._unallocated_rent_advance(v_res_id);
    v_adv_months := floor(v_adv / p_old_rent)::integer;
    if v_adv_months > 0 then
      if v_base_until is null then
        select admission_date into v_base_until from public.admissions where id = p_admission;
      end if;
      if v_base_until is not null then
        v_base_until := (v_base_until + (v_adv_months || ' months')::interval)::date;
      end if;
    end if;
  end if;

  return v_base_until;
end $$;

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
  v_new_assign uuid;
  v_old_rent numeric(12,2);
  v_effective_new_rent numeric(12,2);
  v_diff numeric(12,2);
  v_paid_charges numeric(12,2) := 0;
  v_adv numeric(12,2) := 0;
  v_paid numeric(12,2) := 0;
  v_unpaid_id uuid;
  v_paid_until date;
  v_rem_months integer := 1;
  v_rem_diff numeric(12,2);
  v_next_due numeric(12,2);
  v_swap_date date := coalesce(p_swap_date, current_date);
  v_is_future boolean := v_swap_date > current_date;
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

  select id into v_unpaid_id
  from public.rent_charge_balances
  where admission_id = v_assign.admission_id
    and charge_type = 'rent'
    and status = 'unpaid'
    and paid_amount = 0
  order by due_date desc
  limit 1;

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

  perform public._trusted();

  -- Move bed immediately only if swap_date <= today; otherwise keep resident in current PG until swap_date
  if not v_is_future then
    update public.resident_room_assignments set end_at = now() where id = v_assign.id;

    insert into public.resident_room_assignments (
      tenant_id, resident_id, admission_id, building_id, room_id, bed_id, start_at, assigned_by
    ) values (
      v_tenant, p_resident, v_assign.admission_id, v_bed.building_id, v_room.id, p_new_bed, now(), auth.uid()
    ) returning id into v_new_assign;
  end if;

  if v_effective_new_rent > 0 and v_effective_new_rent <> v_old_rent then
    update public.admissions set monthly_rent = v_effective_new_rent where id = v_assign.admission_id;

    if v_unpaid_id is not null and not v_is_future then
      update public.rent_charges set amount = v_effective_new_rent where id = v_unpaid_id;
      v_next_due := v_effective_new_rent;
    elsif v_paid > 0 and v_rem_diff > 0 then
      insert into public.rent_charges (
        tenant_id, resident_id, admission_id, building_id, charge_type, description, due_date, amount, created_by
      ) values (
        v_tenant, p_resident, v_assign.admission_id, v_bed.building_id, 'rent',
        'Room transfer rent difference (' || v_rem_months || case when v_rem_months = 1 then ' month' else ' months' end
          || coalesce(' until ' || to_char(v_paid_until, 'DD Mon YYYY'), '') || ')',
        v_swap_date, v_rem_diff, auth.uid()
      );
      v_next_due := v_rem_diff;
    elsif v_paid > 0 and v_rem_diff < 0 then
      v_next_due := greatest(0, v_effective_new_rent + v_rem_diff);
    else
      v_next_due := v_effective_new_rent;
    end if;
  else
    v_next_due := v_effective_new_rent;
  end if;

  insert into public.resident_room_transfers (
    tenant_id, resident_id, admission_id, transfer_kind,
    from_building_name, from_room_number, from_bed_label, from_monthly_rent,
    to_building_id, to_room_id, to_bed_id,
    to_building_name, to_room_number, to_bed_label, to_monthly_rent,
    rent_difference, deposit_amount, amount_paid, next_due_amount,
    paid_until, remaining_months, swap_date, applied, notes, status, created_by
  ) values (
    v_tenant, p_resident, v_assign.admission_id, 'transfer',
    v_old_bldg, v_old_room, v_old_bed, v_old_rent,
    v_bed.building_id, v_room.id, p_new_bed,
    v_new_bldg, v_room.room_number, v_bed.bed_label, v_effective_new_rent,
    v_diff, coalesce(v_adm.security_deposit, 0), v_paid, v_next_due,
    v_paid_until, v_rem_months, v_swap_date, not v_is_future, nullif(trim(p_notes), ''), 'pending_acceptance', auth.uid()
  );

  perform public.write_audit(
    v_tenant,
    'resident.transferred_bed',
    'resident',
    p_resident,
    jsonb_build_object('old_bed_id', v_assign.bed_id, 'old_room_id', v_assign.room_id, 'old_rent', v_old_rent),
    jsonb_build_object('new_bed_id', p_new_bed, 'new_room_id', v_room.id, 'new_rent', v_effective_new_rent, 'swap_date', v_swap_date, 'scheduled', v_is_future, 'remaining_months', v_rem_months, 'notes', p_notes)
  );

  return jsonb_build_object(
    'ok', true,
    'resident_id', p_resident,
    'new_assignment_id', v_new_assign,
    'scheduled', v_is_future,
    'room_number', v_room.room_number,
    'bed_label', v_bed.bed_label
  );
end $$;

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
  v_old_rent_a numeric(12,2); v_new_rent_a numeric(12,2); v_diff_a numeric(12,2); v_paid_a numeric(12,2); v_next_due_a numeric(12,2); v_unpaid_a uuid;
  v_old_rent_b numeric(12,2); v_new_rent_b numeric(12,2); v_diff_b numeric(12,2); v_paid_b numeric(12,2); v_next_due_b numeric(12,2); v_unpaid_b uuid;
  v_paid_until_a date; v_rem_months_a integer := 1; v_rem_diff_a numeric(12,2); v_age_a interval;
  v_paid_until_b date; v_rem_months_b integer := 1; v_rem_diff_b numeric(12,2); v_age_b interval;
  v_swap_date date := coalesce(p_swap_date, current_date);
  v_is_future boolean := v_swap_date > current_date;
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

  select id into v_unpaid_a from public.rent_charge_balances
  where admission_id = v_assign_a.admission_id and charge_type = 'rent' and status = 'unpaid' and paid_amount = 0
  order by due_date desc limit 1;

  select id into v_unpaid_b from public.rent_charge_balances
  where admission_id = v_assign_b.admission_id and charge_type = 'rent' and status = 'unpaid' and paid_amount = 0
  order by due_date desc limit 1;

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

  perform public._trusted();

  if not v_is_future then
    update public.resident_room_assignments set end_at = now()
    where id in (v_assign_a.id, v_assign_b.id);

    insert into public.resident_room_assignments (
      tenant_id, resident_id, admission_id, building_id, room_id, bed_id, start_at, assigned_by
    ) values (
      v_tenant, p_resident_a, v_assign_a.admission_id, v_assign_b.building_id, v_assign_b.room_id, v_assign_b.bed_id, now(), auth.uid()
    );

    insert into public.resident_room_assignments (
      tenant_id, resident_id, admission_id, building_id, room_id, bed_id, start_at, assigned_by
    ) values (
      v_tenant, p_resident_b, v_assign_b.admission_id, v_assign_a.building_id, v_assign_a.room_id, v_assign_a.bed_id, now(), auth.uid()
    );
  end if;

  if v_new_rent_a > 0 and v_new_rent_a <> v_old_rent_a then
    update public.admissions set monthly_rent = v_new_rent_a where id = v_assign_a.admission_id;
    if v_unpaid_a is not null and not v_is_future then
      update public.rent_charges set amount = v_new_rent_a where id = v_unpaid_a;
      v_next_due_a := v_new_rent_a;
    elsif v_paid_a > 0 and v_rem_diff_a > 0 then
      insert into public.rent_charges (
        tenant_id, resident_id, admission_id, building_id, charge_type, description, due_date, amount, created_by
      ) values (
        v_tenant, p_resident_a, v_assign_a.admission_id, v_assign_b.building_id, 'rent',
        'Bed swap rent difference (' || v_rem_months_a || case when v_rem_months_a = 1 then ' month' else ' months' end
          || coalesce(' until ' || to_char(v_paid_until_a, 'DD Mon YYYY'), '') || ')',
        v_swap_date, v_rem_diff_a, auth.uid()
      );
      v_next_due_a := v_rem_diff_a;
    elsif v_paid_a > 0 and v_rem_diff_a < 0 then
      v_next_due_a := greatest(0, v_new_rent_a + v_rem_diff_a);
    else
      v_next_due_a := v_new_rent_a;
    end if;
  else
    v_next_due_a := v_new_rent_a;
  end if;

  if v_new_rent_b > 0 and v_new_rent_b <> v_old_rent_b then
    update public.admissions set monthly_rent = v_new_rent_b where id = v_assign_b.admission_id;
    if v_unpaid_b is not null and not v_is_future then
      update public.rent_charges set amount = v_new_rent_b where id = v_unpaid_b;
      v_next_due_b := v_new_rent_b;
    elsif v_paid_b > 0 and v_rem_diff_b > 0 then
      insert into public.rent_charges (
        tenant_id, resident_id, admission_id, building_id, charge_type, description, due_date, amount, created_by
      ) values (
        v_tenant, p_resident_b, v_assign_b.admission_id, v_assign_a.building_id, 'rent',
        'Bed swap rent difference (' || v_rem_months_b || case when v_rem_months_b = 1 then ' month' else ' months' end
          || coalesce(' until ' || to_char(v_paid_until_b, 'DD Mon YYYY'), '') || ')',
        v_swap_date, v_rem_diff_b, auth.uid()
      );
      v_next_due_b := v_rem_diff_b;
    elsif v_paid_b > 0 and v_rem_diff_b < 0 then
      v_next_due_b := greatest(0, v_new_rent_b + v_rem_diff_b);
    else
      v_next_due_b := v_new_rent_b;
    end if;
  else
    v_next_due_b := v_new_rent_b;
  end if;

  insert into public.resident_room_transfers (
    tenant_id, resident_id, admission_id, transfer_kind,
    from_building_name, from_room_number, from_bed_label, from_monthly_rent,
    to_building_id, to_room_id, to_bed_id,
    to_building_name, to_room_number, to_bed_label, to_monthly_rent,
    rent_difference, deposit_amount, amount_paid, next_due_amount,
    paid_until, remaining_months, swap_date, applied, notes, status, created_by
  ) values
  (
    v_tenant, p_resident_a, v_assign_a.admission_id, 'swap',
    v_bldg_a, v_room_a, v_bed_a, v_old_rent_a,
    v_assign_b.building_id, v_assign_b.room_id, v_assign_b.bed_id,
    v_bldg_b, v_room_b, v_bed_b, v_new_rent_a,
    v_diff_a, coalesce(v_adm_a.security_deposit, 0), v_paid_a, v_next_due_a,
    v_paid_until_a, v_rem_months_a, v_swap_date, not v_is_future, nullif(trim(p_notes), ''), 'pending_acceptance', auth.uid()
  ),
  (
    v_tenant, p_resident_b, v_assign_b.admission_id, 'swap',
    v_bldg_b, v_room_b, v_bed_b, v_old_rent_b,
    v_assign_a.building_id, v_assign_a.room_id, v_assign_a.bed_id,
    v_bldg_a, v_room_a, v_bed_a, v_new_rent_b,
    v_diff_b, coalesce(v_adm_b.security_deposit, 0), v_paid_b, v_next_due_b,
    v_paid_until_b, v_rem_months_b, v_swap_date, not v_is_future, nullif(trim(p_notes), ''), 'pending_acceptance', auth.uid()
  );

  perform public.write_audit(
    v_tenant,
    'resident.swapped_beds',
    'resident',
    p_resident_a,
    jsonb_build_object('resident_a', p_resident_a, 'bed_a', v_assign_a.bed_id, 'rent_a', v_old_rent_a),
    jsonb_build_object('resident_b', p_resident_b, 'bed_b', v_assign_b.bed_id, 'rent_b', v_old_rent_b, 'swap_date', v_swap_date, 'scheduled', v_is_future, 'notes', p_notes)
  );

  return jsonb_build_object('ok', true, 'resident_a', p_resident_a, 'resident_b', p_resident_b, 'scheduled', v_is_future);
end $$;
