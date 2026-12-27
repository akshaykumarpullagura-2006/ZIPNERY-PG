-- Fix parameter order when review_payment_submission() calls record_payment():
-- record_payment expects (p_resident, p_amount, p_method, p_reference, p_paid_at, p_allocations, p_idempotency_key, p_notes).
-- Previously p_notes, null, and p_idempotency_key were passed in the wrong positions, causing a jsonb cast error on approve.

create or replace function public.review_payment_submission(
  p_submission uuid,
  p_decision text,
  p_note text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_sub record;
  v_res record;
  v_rec jsonb;
begin
  select * into v_sub from public.payment_submissions where id = p_submission for update;
  if v_sub is null or not public.can_access_building(v_sub.tenant_id, v_sub.building_id, array['owner','manager']) then
    raise exception 'NOT_FOUND: payment submission not found' using errcode = 'P0001';
  end if;
  if v_sub.status <> 'pending' then
    raise exception 'VALIDATION_ERROR: payment submission has already been reviewed' using errcode = 'P0001';
  end if;
  if p_decision not in ('approve','reject') then
    raise exception 'VALIDATION_ERROR: decision must be approve or reject' using errcode = 'P0001';
  end if;

  select id, user_id, full_name into v_res from public.residents where id = v_sub.resident_id;

  if p_decision = 'approve' then
    v_rec := public.record_payment(
      v_sub.resident_id,
      v_sub.amount,
      v_sub.payment_method,
      v_sub.transaction_reference,
      v_sub.paid_at,
      null::jsonb,
      'submission:' || v_sub.id::text,
      coalesce(nullif(trim(p_note), ''), v_sub.notes, 'Approved resident payment proof')
    );

    update public.payment_submissions
    set
      status = 'approved',
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      review_note = nullif(trim(p_note), ''),
      payment_transaction_id = (v_rec->>'payment_id')::uuid
    where id = p_submission;

    return v_rec;
  else
    update public.payment_submissions
    set
      status = 'rejected',
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      review_note = nullif(trim(p_note), '')
    where id = p_submission;

    if v_res.user_id is not null then
      perform public._notify(
        v_sub.tenant_id,
        v_res.user_id,
        'payment',
        'Payment proof rejected',
        coalesce(nullif(trim(p_note), ''), 'Please verify your payment details and submit again.'),
        'payment_submission',
        p_submission
      );
    end if;

    perform public.write_audit(v_sub.tenant_id, 'payment_submission.rejected', 'payment_submission', p_submission, null,
      jsonb_build_object('reason', p_note));

    return jsonb_build_object('status', 'rejected');
  end if;
end $$;

grant execute on function public.review_payment_submission(uuid, text, text) to authenticated;
