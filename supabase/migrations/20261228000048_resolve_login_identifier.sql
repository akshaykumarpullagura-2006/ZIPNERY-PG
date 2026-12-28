-- Resolve a mobile number or RES-xxxxxx code to the account's auth email
-- so mobile/code login works on static/Vercel deployments without /api/auth/resolve-identifier.

create or replace function public.resolve_login_identifier(
  p_identifier text,
  p_portal text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_clean text := trim(coalesce(p_identifier, ''));
  v_digits text;
  v_phone10 text;
  v_email text;
  v_user_id uuid;
  v_res record;
  v_mem_status text;
begin
  if v_clean = '' then
    return jsonb_build_object('error', 'Identifier is required');
  end if;

  -- Email passed directly
  if position('@' in v_clean) > 0 then
    v_email := lower(v_clean);
    select user_id, status into v_res
    from public.residents
    where lower(email) = v_email
    limit 1;

    if v_res.user_id is not null then
      select status into v_mem_status
      from public.tenant_memberships
      where user_id = v_res.user_id
      limit 1;
      if v_mem_status = 'suspended' or v_res.status = 'blocked' then
        return jsonb_build_object('error', 'Your portal access has been suspended by management. Please contact your PG manager or owner.');
      end if;
    end if;

    return jsonb_build_object('email', v_email);
  end if;

  -- Resident code (RES-000001 etc.)
  if upper(v_clean) like 'RES-%' then
    select r.id, r.user_id, r.email, r.phone, r.status into v_res
    from (
      select
        id,
        user_id,
        email,
        phone,
        status,
        resident_code,
        row_number() over (order by created_at asc) as rn
      from public.residents
    ) r
    where upper(coalesce(r.resident_code, '')) = upper(v_clean)
       or ('RES-' || lpad(r.rn::text, 6, '0')) = upper(v_clean)
       or ('RES-' || upper(substr(replace(r.id::text, '-', ''), 1, 6))) = upper(v_clean)
    limit 1;

    if v_res.id is not null then
      if v_res.user_id is not null then
        select status into v_mem_status
        from public.tenant_memberships
        where user_id = v_res.user_id
        limit 1;
        if v_mem_status = 'suspended' or v_res.status = 'blocked' then
          return jsonb_build_object('error', 'Your portal access has been suspended by management. Please contact your PG manager or owner.');
        end if;
      end if;

      if v_res.email is not null and trim(v_res.email) <> '' then
        return jsonb_build_object('email', lower(trim(v_res.email)), 'role', 'resident');
      end if;

      v_digits := regexp_replace(coalesce(v_res.phone, ''), '\D', '', 'g');
      if length(v_digits) >= 5 then
        v_phone10 := right(v_digits, 10);
        return jsonb_build_object('email', v_phone10 || '@resident.zipnary.internal', 'role', 'resident');
      end if;
    end if;

    return jsonb_build_object('error', 'Invalid Login ID or Password. Please check and try again.');
  end if;

  -- Mobile number
  v_digits := regexp_replace(v_clean, '\D', '', 'g');
  if length(v_digits) < 5 then
    return jsonb_build_object('error', 'Please enter a valid mobile number or email');
  end if;
  v_phone10 := right(v_digits, 10);

  -- 1. Manager portal priority
  if p_portal = 'manager' then
    select u.email into v_email
    from auth.users u
    join public.tenant_memberships tm on tm.user_id = u.id
    where tm.role = 'manager'
      and tm.status = 'active'
      and (
        right(regexp_replace(coalesce(u.phone, ''), '\D', '', 'g'), 10) = v_phone10
        or right(regexp_replace(coalesce(u.raw_user_meta_data->>'phone', ''), '\D', '', 'g'), 10) = v_phone10
        or lower(coalesce(u.email, '')) like v_phone10 || '%'
        or regexp_replace(coalesce(tm.invite_email, ''), '\D', '', 'g') like '%' || v_phone10 || '%'
      )
    limit 1;
    if v_email is not null then
      return jsonb_build_object('email', lower(v_email), 'role', 'manager');
    end if;
  end if;

  -- 2. Chef / Kitchen portal priority
  if p_portal = 'kitchen' then
    select u.email into v_email
    from auth.users u
    join public.tenant_memberships tm on tm.user_id = u.id
    where tm.role = 'chef'
      and tm.status = 'active'
      and (
        right(regexp_replace(coalesce(u.phone, ''), '\D', '', 'g'), 10) = v_phone10
        or right(regexp_replace(coalesce(u.raw_user_meta_data->>'phone', ''), '\D', '', 'g'), 10) = v_phone10
        or lower(coalesce(u.email, '')) like v_phone10 || '%'
        or regexp_replace(coalesce(tm.invite_email, ''), '\D', '', 'g') like '%' || v_phone10 || '%'
      )
    limit 1;
    if v_email is not null then
      return jsonb_build_object('email', lower(v_email), 'role', 'chef');
    end if;
  end if;

  -- 3. Resident lookup
  select r.id, r.user_id, r.email, r.phone, r.status into v_res
  from public.residents r
  where right(regexp_replace(coalesce(r.phone, ''), '\D', '', 'g'), 10) = v_phone10
  order by (r.user_id is not null) desc, r.created_at desc
  limit 1;

  if v_res.id is not null then
    if v_res.user_id is not null then
      select status into v_mem_status
      from public.tenant_memberships
      where user_id = v_res.user_id
      limit 1;
      if v_mem_status = 'suspended' or v_res.status = 'blocked' then
        return jsonb_build_object('error', 'Your portal access has been suspended by management. Please contact your PG manager or owner.');
      end if;

      select email into v_email from auth.users where id = v_res.user_id;
      if v_email is not null then
        return jsonb_build_object('email', lower(v_email), 'role', 'resident');
      end if;
    end if;

    if v_res.email is not null and trim(v_res.email) <> '' then
      return jsonb_build_object('email', lower(trim(v_res.email)), 'role', 'resident');
    end if;

    return jsonb_build_object('email', v_phone10 || '@resident.zipnary.internal', 'role', 'resident');
  end if;

  -- 4. Fallback: match any auth user by phone/metadata/internal email
  select u.id, u.email into v_user_id, v_email
  from auth.users u
  where right(regexp_replace(coalesce(u.phone, ''), '\D', '', 'g'), 10) = v_phone10
     or right(regexp_replace(coalesce(u.raw_user_meta_data->>'phone', ''), '\D', '', 'g'), 10) = v_phone10
     or lower(coalesce(u.email, '')) = v_phone10 || '@resident.zipnary.internal'
  order by u.created_at desc
  limit 1;

  if v_email is not null then
    return jsonb_build_object('email', lower(v_email));
  end if;

  return jsonb_build_object('error', 'Invalid Login ID or Password. Please check and try again.');
end $$;

grant execute on function public.resolve_login_identifier(text, text) to anon, authenticated;
