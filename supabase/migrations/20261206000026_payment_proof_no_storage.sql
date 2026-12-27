-- Migration 26: Allow payment submissions without storing screenshots
-- Screenshots are parsed client-side for payment details and discarded immediately.

alter table public.payment_submissions
  alter column screenshot_path drop not null;

create or replace function public.submit_payment_proof(
  p_amount numeric,
  p_method text,
  p_reference text,
  p_paid_at timestamptz,
  p_notes text,
  p_screenshot_path text default null,
  p_extracted jsonb default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_res record;
  v_id uuid;
  v_path text;
begin
  select r.id as resident_id, r.tenant_id, r.full_name, a.building_id
  into v_res
  from public.residents r
  join public.tenants t on t.id = r.tenant_id and t.status = 'active'
  join public.resident_room_assignments a on a.resident_id = r.id and a.end_at is null
  where r.user_id = auth.uid() and r.status = 'active'
  limit 1;

  if v_res is null then
    raise exception 'FORBIDDEN: No active resident stay found' using errcode = 'P0001';
  end if;
  if coalesce(p_amount, 0) <= 0 then
    raise exception 'VALIDATION_ERROR: amount must be greater than zero' using errcode = 'P0001';
  end if;
  if p_method not in ('upi','bank_transfer','cash','card','other') then
    raise exception 'VALIDATION_ERROR: invalid payment method' using errcode = 'P0001';
  end if;

  v_path := nullif(trim(coalesce(p_screenshot_path, '')), '');
  if v_path is not null and v_path not like (v_res.tenant_id::text || '/' || v_res.resident_id::text || '/%') then
    raise exception 'VALIDATION_ERROR: invalid screenshot path' using errcode = 'P0001';
  end if;

  insert into public.payment_submissions (
    tenant_id, building_id, resident_id, amount, payment_method,
    transaction_reference, paid_at, notes, screenshot_path, extracted_details, status
  )
  values (
    v_res.tenant_id, v_res.building_id, v_res.resident_id, p_amount, p_method,
    nullif(trim(p_reference), ''), coalesce(p_paid_at, now()), nullif(trim(p_notes), ''),
    v_path, p_extracted, 'pending'
  )
  returning id into v_id;

  perform public._notify_owners(
    v_res.tenant_id,
    'payment_approval',
    'Payment approval needed: ' || v_res.full_name,
    '₹' || to_char(p_amount, 'FM99,99,99,990.00') || coalesce(' · Ref: ' || nullif(trim(p_reference), ''), ''),
    'payment_submission',
    v_id
  );
  perform public.write_audit(v_res.tenant_id, 'payment_submission.created', 'payment_submission', v_id, null,
    jsonb_build_object('resident_id', v_res.resident_id, 'amount', p_amount, 'reference', p_reference));

  return v_id;
end $$;
