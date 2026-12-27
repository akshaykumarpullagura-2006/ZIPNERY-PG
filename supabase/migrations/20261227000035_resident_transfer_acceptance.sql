-- Track room transfers and bed swaps with clear financial terms (old/new rent, difference,
-- deposit carried forward) so residents can view the full history and accept in their portal.

create table if not exists public.resident_room_transfers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  resident_id uuid not null references public.residents(id) on delete cascade,
  transfer_kind text not null check (transfer_kind in ('transfer', 'swap')),
  from_building_name text,
  from_room_number text,
  from_bed_label text,
  from_monthly_rent numeric(12,2) not null default 0,
  to_building_name text,
  to_room_number text,
  to_bed_label text,
  to_monthly_rent numeric(12,2) not null default 0,
  rent_difference numeric(12,2) not null default 0,
  deposit_amount numeric(12,2) not null default 0,
  notes text,
  status text not null default 'pending_acceptance' check (status in ('pending_acceptance', 'accepted')),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  accepted_at timestamptz
);

create index if not exists resident_room_transfers_resident_idx
  on public.resident_room_transfers (resident_id, created_at desc);

alter table public.resident_room_transfers enable row level security;

drop policy if exists resident_room_transfers_select on public.resident_room_transfers;
create policy resident_room_transfers_select on public.resident_room_transfers for select
  using (
    resident_id in (select public.my_resident_ids())
    or public.has_tenant_role(tenant_id, array['owner', 'manager'])
  );

grant select on public.resident_room_transfers to authenticated;

-- Resident accepts a pending room transfer / swap & its financial terms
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
  if v_t.status = 'accepted' then
    return;
  end if;

  update public.resident_room_transfers
  set status = 'accepted', accepted_at = now()
  where id = p_transfer;

  perform public.write_audit(
    v_t.tenant_id,
    'resident.transfer_accepted',
    'resident_room_transfer',
    p_transfer,
    null,
    jsonb_build_object('resident_id', v_t.resident_id)
  );
end $$;

grant execute on function public.accept_room_transfer(uuid) to authenticated;

-- Update transfer_resident_bed to log the transfer + money history for resident acceptance
create or replace function public.transfer_resident_bed(
  p_resident uuid,
  p_new_bed uuid,
  p_new_rent numeric default null,
  p_notes text default null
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

  perform public._trusted();

  update public.resident_room_assignments set end_at = now() where id = v_assign.id;

  insert into public.resident_room_assignments (
    tenant_id, resident_id, admission_id, building_id, room_id, bed_id, start_at, assigned_by
  ) values (
    v_tenant, p_resident, v_assign.admission_id, v_bed.building_id, v_room.id, p_new_bed, now(), auth.uid()
  ) returning id into v_new_assign;

  if p_new_rent is not null and p_new_rent > 0 then
    update public.admissions set monthly_rent = p_new_rent where id = v_assign.admission_id;
  end if;

  insert into public.resident_room_transfers (
    tenant_id, resident_id, transfer_kind,
    from_building_name, from_room_number, from_bed_label, from_monthly_rent,
    to_building_name, to_room_number, to_bed_label, to_monthly_rent,
    rent_difference, deposit_amount, notes, status, created_by
  ) values (
    v_tenant, p_resident, 'transfer',
    v_old_bldg, v_old_room, v_old_bed, v_old_rent,
    v_new_bldg, v_room.room_number, v_bed.bed_label, v_effective_new_rent,
    v_effective_new_rent - v_old_rent, coalesce(v_adm.security_deposit, 0),
    nullif(trim(p_notes), ''), 'pending_acceptance', auth.uid()
  );

  perform public.write_audit(
    v_tenant,
    'resident.transferred_bed',
    'resident',
    p_resident,
    jsonb_build_object('old_bed_id', v_assign.bed_id, 'old_room_id', v_assign.room_id),
    jsonb_build_object('new_bed_id', p_new_bed, 'new_room_id', v_room.id, 'notes', p_notes)
  );

  return jsonb_build_object(
    'ok', true,
    'resident_id', p_resident,
    'new_assignment_id', v_new_assign,
    'room_number', v_room.room_number,
    'bed_label', v_bed.bed_label
  );
end $$;

-- Update swap_resident_beds to log transfer + money history for both residents
create or replace function public.swap_resident_beds(
  p_resident_a uuid,
  p_resident_b uuid,
  p_notes text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_assign_a record;
  v_assign_b record;
  v_adm_a record;
  v_adm_b record;
  v_bldg_a text; v_room_a text; v_bed_a text;
  v_bldg_b text; v_room_b text; v_bed_b text;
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
  select room_number into v_room_a from public.rooms where id = v_assign_a.room_id;
  select bed_label into v_bed_a from public.beds where id = v_assign_a.bed_id;
  select name into v_bldg_b from public.buildings where id = v_assign_b.building_id;
  select room_number into v_room_b from public.rooms where id = v_assign_b.room_id;
  select bed_label into v_bed_b from public.beds where id = v_assign_b.bed_id;

  perform public._trusted();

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

  insert into public.resident_room_transfers (
    tenant_id, resident_id, transfer_kind,
    from_building_name, from_room_number, from_bed_label, from_monthly_rent,
    to_building_name, to_room_number, to_bed_label, to_monthly_rent,
    rent_difference, deposit_amount, notes, status, created_by
  ) values
  (
    v_tenant, p_resident_a, 'swap',
    v_bldg_a, v_room_a, v_bed_a, coalesce(v_adm_a.monthly_rent, 0),
    v_bldg_b, v_room_b, v_bed_b, coalesce(v_adm_a.monthly_rent, 0),
    0, coalesce(v_adm_a.security_deposit, 0),
    nullif(trim(p_notes), ''), 'pending_acceptance', auth.uid()
  ),
  (
    v_tenant, p_resident_b, 'swap',
    v_bldg_b, v_room_b, v_bed_b, coalesce(v_adm_b.monthly_rent, 0),
    v_bldg_a, v_room_a, v_bed_a, coalesce(v_adm_b.monthly_rent, 0),
    0, coalesce(v_adm_b.security_deposit, 0),
    nullif(trim(p_notes), ''), 'pending_acceptance', auth.uid()
  );

  perform public.write_audit(
    v_tenant,
    'resident.swapped_beds',
    'resident',
    p_resident_a,
    jsonb_build_object('resident_a', p_resident_a, 'bed_a', v_assign_a.bed_id),
    jsonb_build_object('resident_b', p_resident_b, 'bed_b', v_assign_b.bed_id, 'notes', p_notes)
  );

  return jsonb_build_object('ok', true, 'resident_a', p_resident_a, 'resident_b', p_resident_b);
end $$;
