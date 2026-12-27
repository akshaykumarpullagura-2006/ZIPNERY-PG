-- Support selecting billing duration (monthly = 1 month, or N months) when the owner
-- reviews and approves a pending admission request, and bill monthly_rent * months_paying.

alter table public.admissions
  add column if not exists months_paying integer not null default 1
  check (months_paying >= 1 and months_paying <= 60);

create or replace function public.update_pending_admission_terms(
  p_admission uuid,
  p_admission_date date,
  p_monthly_rent numeric,
  p_security_deposit numeric,
  p_setup_fee numeric,
  p_mess_included boolean,
  p_months_paying integer default 1
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_a record;
  v_months integer := coalesce(p_months_paying, 1);
begin
  select * into v_a from public.admissions where id = p_admission for update;
  if v_a is null or not public.has_tenant_role(v_a.tenant_id, array['owner']) then
    raise exception 'NOT_FOUND: admission not found' using errcode = 'P0001';
  end if;
  if v_a.status <> 'pending_review' then
    raise exception 'CONFLICT: only pending admissions can be edited' using errcode = 'P0001';
  end if;
  if coalesce(p_monthly_rent, -1) < 0 or coalesce(p_security_deposit, -1) < 0 or coalesce(p_setup_fee, -1) < 0 then
    raise exception 'VALIDATION_ERROR: amounts cannot be negative' using errcode = 'P0001';
  end if;
  if p_admission_date is null then
    raise exception 'VALIDATION_ERROR: admission date is required' using errcode = 'P0001';
  end if;
  if v_months < 1 or v_months > 60 then
    raise exception 'VALIDATION_ERROR: months must be between 1 and 60' using errcode = 'P0001';
  end if;

  update public.admissions
  set
    admission_date = p_admission_date,
    monthly_rent = p_monthly_rent,
    security_deposit = p_security_deposit,
    setup_fee = p_setup_fee,
    mess_included = coalesce(p_mess_included, true),
    months_paying = v_months
  where id = p_admission;

  perform public.write_audit(
    v_a.tenant_id,
    'admission.terms_updated',
    'admission',
    p_admission,
    jsonb_build_object(
      'admission_date', v_a.admission_date,
      'monthly_rent', v_a.monthly_rent,
      'security_deposit', v_a.security_deposit,
      'setup_fee', v_a.setup_fee,
      'mess_included', v_a.mess_included,
      'months_paying', v_a.months_paying
    ),
    jsonb_build_object(
      'admission_date', p_admission_date,
      'monthly_rent', p_monthly_rent,
      'security_deposit', p_security_deposit,
      'setup_fee', p_setup_fee,
      'mess_included', coalesce(p_mess_included, true),
      'months_paying', v_months
    )
  );
end $$;

grant execute on function public.update_pending_admission_terms(uuid, date, numeric, numeric, numeric, boolean, integer) to authenticated;

create or replace function public.review_admission(p_admission uuid, p_decision text, p_notes text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_a record; v_period_end date; v_first_rent numeric(12,2); v_months integer;
begin
  select * into v_a from public.admissions where id = p_admission for update;
  if v_a is null or (auth.uid() is not null and not (public.is_platform_admin() or public.can_access_building(v_a.tenant_id, v_a.building_id, array['owner','manager']))) then
    raise exception 'NOT_FOUND: admission not found' using errcode = 'P0001';
  end if;
  if v_a.status = 'approved' and p_decision = 'approve' then
    return jsonb_build_object('status', 'approved', 'already', true);
  end if;
  if v_a.status <> 'pending_review' then
    raise exception 'CONFLICT: admission is already %', v_a.status using errcode = 'P0001';
  end if;
  perform public._trusted();

  if p_decision = 'reject' then
    update public.admissions set status = 'rejected', review_notes = p_notes, approved_by = auth.uid(), approved_at = now()
      where id = p_admission;
    update public.residents set status = 'blocked' where id = v_a.resident_id and status = 'pending';
    perform public.write_audit(v_a.tenant_id, 'admission.rejected', 'admission', p_admission, null, jsonb_build_object('notes', p_notes));
    return jsonb_build_object('status', 'rejected');
  elsif p_decision <> 'approve' then
    raise exception 'VALIDATION_ERROR: invalid decision' using errcode = 'P0001';
  end if;

  perform 1 from public.beds where id = v_a.bed_id and status = 'active' for update;
  if not found then raise exception 'CONFLICT: bed is no longer available' using errcode = 'P0001'; end if;
  if exists (select 1 from public.resident_room_assignments where bed_id = v_a.bed_id and end_at is null) then
    raise exception 'CONFLICT: bed has been allocated to another resident' using errcode = 'P0001';
  end if;

  insert into public.resident_room_assignments (tenant_id, resident_id, admission_id, building_id, room_id, bed_id, start_at, assigned_by)
  values (v_a.tenant_id, v_a.resident_id, v_a.id, v_a.building_id, v_a.room_id, v_a.bed_id,
          greatest(now(), v_a.admission_date::timestamptz), auth.uid());

  update public.admissions set status = 'approved', review_notes = p_notes, approved_by = auth.uid(), approved_at = now()
    where id = p_admission;
  update public.residents set status = 'active' where id = v_a.resident_id;

  v_months := greatest(1, coalesce(v_a.months_paying, 1));
  v_period_end := (v_a.admission_date + (v_months || ' months')::interval - interval '1 day')::date;
  v_first_rent := v_a.monthly_rent * v_months;
  if v_first_rent > 0 then
    insert into public.rent_charges (tenant_id, resident_id, admission_id, building_id, charge_type, description,
                                     period_start, period_end, due_date, amount, created_by)
    values (v_a.tenant_id, v_a.resident_id, v_a.id, v_a.building_id, 'rent',
            'Rent ' || to_char(v_a.admission_date, 'DD Mon') || ' – ' || to_char(v_period_end, 'DD Mon YYYY')
              || case when v_months > 1 then ' (' || v_months || ' months)' else '' end,
            v_a.admission_date, v_period_end, v_a.admission_date, v_first_rent, auth.uid());
  end if;
  if v_a.security_deposit > 0 then
    insert into public.rent_charges (tenant_id, resident_id, admission_id, building_id, charge_type, description, due_date, amount, created_by)
    values (v_a.tenant_id, v_a.resident_id, v_a.id, v_a.building_id, 'deposit', 'Security deposit (refundable)',
            v_a.admission_date, v_a.security_deposit, auth.uid());
  end if;
  if v_a.setup_fee > 0 then
    insert into public.rent_charges (tenant_id, resident_id, admission_id, building_id, charge_type, description, due_date, amount, created_by)
    values (v_a.tenant_id, v_a.resident_id, v_a.id, v_a.building_id, 'setup_fee', 'One-time setup fee',
            v_a.admission_date, v_a.setup_fee, auth.uid());
  end if;

  perform public.write_audit(v_a.tenant_id, 'admission.approved', 'admission', p_admission);
  return jsonb_build_object('status', 'approved');
exception when unique_violation then
  raise exception 'CONFLICT: bed or resident already has an active assignment' using errcode = 'P0001';
end $$;
