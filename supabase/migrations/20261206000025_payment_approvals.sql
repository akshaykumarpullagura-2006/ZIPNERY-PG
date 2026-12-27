-- Migration 25: Resident Payment QR & Payment Approval Workflow
-- Adds:
--   1. tenants.payment_qr_url & tenants.payment_upi_id (exposed in my_resident_profile())
--   2. payment_qr_codes (public-read QR images) & payment-proofs (private screenshots) storage buckets
--   3. public.payment_submissions table with RLS
--   4. submit_payment_proof(), review_payment_submission(), update_tenant_payment_qr() RPCs

alter table public.tenants
  add column if not exists payment_qr_url text,
  add column if not exists payment_upi_id text;

-- Expose payment_qr_url & payment_upi_id in my_resident_profile() (preserving resident_code)
create or replace function public.my_resident_profile()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'resident_id', r.id,
    'resident_code', coalesce(r.resident_code, 'RES-' || lpad((abs(hashtext(r.id::text)) % 1000000)::text, 6, '0')),
    'tenant_id', r.tenant_id, 'full_name', r.full_name, 'phone', r.phone, 'email', r.email,
    'business_name', t.business_name, 'logo_url', t.logo_url,
    'payment_qr_url', t.payment_qr_url, 'payment_upi_id', t.payment_upi_id,
    'building_id', a.building_id, 'building_name', b.name, 'building_address', b.address,
    'pg_phone', t.phone, 'pg_email', t.email,
    'floor_name', f.name, 'room_number', rm.room_number, 'sharing', rm.sharing_capacity, 'bed_label', bd.bed_label,
    'admission_date', ad.admission_date, 'monthly_rent', ad.monthly_rent, 'security_deposit', ad.security_deposit,
    'mess_included', ad.mess_included, 'share_birthday', r.share_birthday, 'has_birthday', r.date_of_birth is not null,
    'cutoffs', (select jsonb_build_object('breakfast', s.breakfast_cutoff, 'lunch', s.lunch_cutoff, 'dinner', s.dinner_cutoff, 'allow_reviews', s.allow_reviews)
                from public.meal_settings s where s.tenant_id = r.tenant_id),
    'timezone', t.timezone
  )
  from public.residents r
  join public.tenants t on t.id = r.tenant_id and t.status = 'active'
  join public.resident_room_assignments a on a.resident_id = r.id and a.end_at is null
  join public.buildings b on b.id = a.building_id
  join public.rooms rm on rm.id = a.room_id
  join public.floors f on f.id = rm.floor_id
  join public.beds bd on bd.id = a.bed_id
  join public.admissions ad on ad.id = a.admission_id
  where r.user_id = auth.uid() and r.status = 'active'
  limit 1;
$$;

-- Storage buckets
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('payment-qr-codes', 'payment-qr-codes', true, 5242880, array['image/jpeg','image/png','image/webp']),
  ('payment-proofs', 'payment-proofs', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Payment submissions table
create table if not exists public.payment_submissions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  building_id uuid not null references public.buildings(id) on delete cascade,
  resident_id uuid not null references public.residents(id) on delete cascade,
  amount numeric(12,2) not null check (amount > 0),
  payment_method text not null default 'upi' check (payment_method in ('upi','bank_transfer','cash','card','other')),
  transaction_reference text,
  paid_at timestamptz not null default now(),
  notes text,
  screenshot_path text not null,
  extracted_details jsonb,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  review_note text,
  payment_transaction_id uuid references public.payment_transactions(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists payment_submissions_tenant_status on public.payment_submissions (tenant_id, status, created_at desc);
create index if not exists payment_submissions_resident on public.payment_submissions (resident_id, created_at desc);

drop trigger if exists payment_submissions_touch on public.payment_submissions;
create trigger payment_submissions_touch before update on public.payment_submissions
  for each row execute function public.touch_updated_at();

alter table public.payment_submissions enable row level security;

drop policy if exists payment_submissions_select on public.payment_submissions;
create policy payment_submissions_select on public.payment_submissions for select
  using (
    public.can_access_building(tenant_id, building_id, array['owner','manager'])
    or resident_id in (select id from public.residents where user_id = auth.uid())
  );

grant select on public.payment_submissions to authenticated;
revoke all on public.payment_submissions from anon;

-- Storage policies for payment-qr-codes (public read, owner/manager upload)
drop policy if exists payment_qr_select on storage.objects;
create policy payment_qr_select on storage.objects for select
  using (bucket_id = 'payment-qr-codes');

drop policy if exists payment_qr_insert on storage.objects;
create policy payment_qr_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'payment-qr-codes'
    and exists (
      select 1 from public.tenant_memberships m
      where m.user_id = auth.uid() and m.role in ('owner','manager') and m.status = 'active'
        and m.tenant_id::text = (storage.foldername(name))[1]
    )
  );

drop policy if exists payment_qr_update on storage.objects;
create policy payment_qr_update on storage.objects for update to authenticated
  using (
    bucket_id = 'payment-qr-codes'
    and exists (
      select 1 from public.tenant_memberships m
      where m.user_id = auth.uid() and m.role in ('owner','manager') and m.status = 'active'
        and m.tenant_id::text = (storage.foldername(name))[1]
    )
  );

-- Storage policies for payment-proofs (private: resident uploads own, resident + staff read)
drop policy if exists payment_proofs_insert on storage.objects;
create policy payment_proofs_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'payment-proofs'
    and exists (
      select 1 from public.residents r
      where r.user_id = auth.uid() and r.status = 'active'
        and r.tenant_id::text = (storage.foldername(name))[1]
        and r.id::text = (storage.foldername(name))[2]
    )
  );

drop policy if exists payment_proofs_select on storage.objects;
create policy payment_proofs_select on storage.objects for select to authenticated
  using (
    bucket_id = 'payment-proofs'
    and (
      exists (
        select 1 from public.residents r
        where r.user_id = auth.uid()
          and r.tenant_id::text = (storage.foldername(name))[1]
          and r.id::text = (storage.foldername(name))[2]
      )
      or exists (
        select 1 from public.payment_submissions ps
        where ps.screenshot_path = name
          and public.can_access_building(ps.tenant_id, ps.building_id, array['owner','manager'])
      )
    )
  );

-- RPC: owner updates PG payment QR & UPI ID
create or replace function public.update_tenant_payment_qr(
  p_qr_url text,
  p_upi_id text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_tenant_id uuid;
begin
  select t.id into v_tenant_id
  from public.tenants t
  where t.owner_user_id = auth.uid()
  limit 1;

  if v_tenant_id is null then
    select m.tenant_id into v_tenant_id
    from public.tenant_memberships m
    where m.user_id = auth.uid() and m.role in ('owner','manager') and m.status = 'active'
    limit 1;
  end if;

  if v_tenant_id is null then
    raise exception 'FORBIDDEN: Only an owner or manager can update payment QR settings' using errcode = 'P0001';
  end if;

  update public.tenants
  set
    payment_qr_url = nullif(trim(p_qr_url), ''),
    payment_upi_id = nullif(trim(p_upi_id), '')
  where id = v_tenant_id;
end $$;

-- RPC: resident submits payment proof for approval
create or replace function public.submit_payment_proof(
  p_amount numeric,
  p_method text,
  p_reference text,
  p_paid_at timestamptz,
  p_notes text,
  p_screenshot_path text,
  p_extracted jsonb default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_res record;
  v_id uuid;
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
  if coalesce(length(trim(p_screenshot_path)), 0) < 5
     or p_screenshot_path not like (v_res.tenant_id::text || '/' || v_res.resident_id::text || '/%') then
    raise exception 'VALIDATION_ERROR: valid payment screenshot is required' using errcode = 'P0001';
  end if;

  insert into public.payment_submissions (
    tenant_id, building_id, resident_id, amount, payment_method,
    transaction_reference, paid_at, notes, screenshot_path, extracted_details, status
  )
  values (
    v_res.tenant_id, v_res.building_id, v_res.resident_id, p_amount, p_method,
    nullif(trim(p_reference), ''), coalesce(p_paid_at, now()), nullif(trim(p_notes), ''),
    p_screenshot_path, p_extracted, 'pending'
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

-- RPC: owner/manager approves or rejects a payment submission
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
      coalesce(nullif(trim(p_note), ''), v_sub.notes, 'Approved resident payment proof'),
      null,
      'submission:' || v_sub.id::text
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

grant execute on function public.update_tenant_payment_qr(text, text) to authenticated;
grant execute on function public.submit_payment_proof(numeric, text, text, timestamptz, text, text, jsonb) to authenticated;
grant execute on function public.review_payment_submission(uuid, text, text) to authenticated;
