-- Allow PG owner to edit rent, security deposit, setup fee, admission date, and mess
-- inclusion on a pending_review admission before approving & allocating the bed.

create or replace function public.update_pending_admission_terms(
  p_admission uuid,
  p_admission_date date,
  p_monthly_rent numeric,
  p_security_deposit numeric,
  p_setup_fee numeric,
  p_mess_included boolean
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_a record;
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

  update public.admissions
  set
    admission_date = p_admission_date,
    monthly_rent = p_monthly_rent,
    security_deposit = p_security_deposit,
    setup_fee = p_setup_fee,
    mess_included = coalesce(p_mess_included, true)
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
      'mess_included', v_a.mess_included
    ),
    jsonb_build_object(
      'admission_date', p_admission_date,
      'monthly_rent', p_monthly_rent,
      'security_deposit', p_security_deposit,
      'setup_fee', p_setup_fee,
      'mess_included', coalesce(p_mess_included, true)
    )
  );
end $$;

grant execute on function public.update_pending_admission_terms(uuid, date, numeric, numeric, numeric, boolean) to authenticated;
