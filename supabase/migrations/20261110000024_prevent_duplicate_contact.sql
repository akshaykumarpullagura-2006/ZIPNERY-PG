-- Migration 24: Prevent duplicate contact numbers for residents in a tenant.
-- Enforces that no two pending or active residents within the same PG business can share the same contact number.

-- 1. Trigger function on public.residents
create or replace function public.check_resident_phone_unique()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_norm text;
begin
  if NEW.status in ('pending', 'active') then
    v_norm := right(regexp_replace(NEW.phone, '\D', '', 'g'), 10);
    if length(v_norm) >= 10 then
      if exists (
        select 1 from public.residents
        where tenant_id = NEW.tenant_id
          and id != coalesce(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
          and status in ('pending', 'active')
          and right(regexp_replace(phone, '\D', '', 'g'), 10) = v_norm
      ) then
        raise exception 'CONFLICT: contact is already registered' using errcode = 'P0001';
      end if;
    end if;
  end if;
  return NEW;
end;
$$;

drop trigger if exists trg_check_resident_phone on public.residents;
create trigger trg_check_resident_phone
  before insert or update of phone, status on public.residents
  for each row execute function public.check_resident_phone_unique();

-- 2. Update create_admission to validate duplicate contact up front
create or replace function public.create_admission(p_bed uuid, p_resident jsonb, p_terms jsonb, p_idempotency_key text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_bed record; v_tenant uuid; v_room record; v_res uuid; v_adm uuid; v_prev jsonb;
  v_limit integer; v_count integer; v_phone_norm text;
begin
  select * into v_bed from public.beds where id = p_bed and status = 'active';
  if v_bed is null then raise exception 'NOT_FOUND: bed not found' using errcode = 'P0001'; end if;
  v_tenant := public._require_building(v_bed.building_id, array['owner','manager']);

  v_prev := public._idem_get(v_tenant, 'create_admission', p_idempotency_key);
  if v_prev is not null then return (v_prev->>'admission_id')::uuid; end if;

  if coalesce(length(trim(p_resident->>'full_name')),0) < 2 then
    raise exception 'VALIDATION_ERROR: full name is required' using errcode = 'P0001'; end if;
  if coalesce(p_resident->>'phone','') !~ '^\+?[0-9 ]{10,15}$' then
    raise exception 'VALIDATION_ERROR: enter a valid mobile number' using errcode = 'P0001'; end if;
  if nullif(p_resident->>'email','') is not null and p_resident->>'email' !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'VALIDATION_ERROR: enter a valid email' using errcode = 'P0001'; end if;
  if (p_terms->>'admission_date') is null then
    raise exception 'VALIDATION_ERROR: admission date is required' using errcode = 'P0001'; end if;
  if coalesce((p_terms->>'monthly_rent')::numeric, -1) < 0 then
    raise exception 'VALIDATION_ERROR: monthly rent is required' using errcode = 'P0001'; end if;

  -- Duplicate contact check within the same PG business / tenant
  v_phone_norm := right(regexp_replace(p_resident->>'phone', '\D', '', 'g'), 10);
  if length(v_phone_norm) >= 10 and exists (
    select 1 from public.residents
    where tenant_id = v_tenant
      and status in ('pending', 'active')
      and right(regexp_replace(phone, '\D', '', 'g'), 10) = v_phone_norm
  ) then
    raise exception 'CONFLICT: contact is already registered' using errcode = 'P0001';
  end if;

  -- serialize per bed and per tenant (limit check)
  perform pg_advisory_xact_lock(hashtext('bed:' || p_bed::text));
  perform pg_advisory_xact_lock(hashtext('resident-limit:' || v_tenant::text));
  if exists (select 1 from public.resident_room_assignments where bed_id = p_bed and end_at is null) then
    raise exception 'CONFLICT: this bed is already occupied' using errcode = 'P0001'; end if;
  if exists (select 1 from public.admissions where bed_id = p_bed and status = 'pending_review') then
    raise exception 'CONFLICT: this bed already has a pending admission' using errcode = 'P0001'; end if;

  select resident_limit into v_limit from public.subscriptions where tenant_id = v_tenant;
  select count(*) into v_count from public.residents where tenant_id = v_tenant and status in ('pending','active');
  if v_limit is not null and v_count >= v_limit then
    raise exception 'BUSINESS_RULE_VIOLATION: resident limit of % reached for your plan', v_limit using errcode = 'P0001';
  end if;

  select * into v_room from public.rooms where id = v_bed.room_id;

  insert into public.residents (tenant_id, full_name, phone, email, gender, date_of_birth, occupation,
                                emergency_contact_name, emergency_contact_phone, id_number_last4, status)
  values (v_tenant, trim(p_resident->>'full_name'), trim(p_resident->>'phone'), nullif(lower(trim(p_resident->>'email')), ''),
          nullif(p_resident->>'gender',''), nullif(p_resident->>'date_of_birth','')::date, nullif(p_resident->>'occupation',''),
          nullif(p_resident->>'emergency_contact_name',''), nullif(p_resident->>'emergency_contact_phone',''),
          nullif(right(regexp_replace(coalesce(p_resident->>'id_number_last4',''), '\s', '', 'g'), 4), ''), 'pending')
  returning id into v_res;

  insert into public.admissions (tenant_id, resident_id, building_id, floor_id, room_id, bed_id, admission_date,
                                 monthly_rent, security_deposit, setup_fee, mess_included, source, status, created_by)
  values (v_tenant, v_res, v_bed.building_id, v_room.floor_id, v_room.id, p_bed, (p_terms->>'admission_date')::date,
          (p_terms->>'monthly_rent')::numeric, coalesce((p_terms->>'security_deposit')::numeric, 0),
          coalesce((p_terms->>'setup_fee')::numeric, 0), coalesce((p_terms->>'mess_included')::boolean, true),
          nullif(p_terms->>'source',''), 'pending_review', auth.uid())
  returning id into v_adm;

  perform public._idem_put(v_tenant, 'create_admission', p_idempotency_key, jsonb_build_object('admission_id', v_adm));
  perform public._notify_owners(v_tenant, 'admission', 'New admission awaiting approval',
                                trim(p_resident->>'full_name') || ' — bed ' || v_bed.bed_label, 'admission', v_adm);
  perform public.write_audit(v_tenant, 'admission.created', 'admission', v_adm);
  return v_adm;
end $$;

