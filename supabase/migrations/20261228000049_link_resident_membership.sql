-- Ensure link_resident_portal_user also provisions public.profiles and public.tenant_memberships
-- (and confirms email if needed), and backfill any already-linked active residents.

create or replace function public.link_resident_portal_user(
  p_resident uuid,
  p_user_id uuid
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_res record;
  v_building uuid;
  v_auth_email text;
begin
  select * into v_res from public.residents where id = p_resident for update;
  if v_res is null then
    raise exception 'NOT_FOUND: resident not found' using errcode = 'P0001';
  end if;

  select building_id into v_building from public.admissions
  where resident_id = p_resident and status in ('approved', 'completed')
  order by created_at desc limit 1;

  if v_building is null or not public.can_access_building(v_res.tenant_id, v_building, array['owner', 'manager']) then
    raise exception 'FORBIDDEN: access denied' using errcode = 'P0001';
  end if;

  if v_res.user_id is not null and v_res.user_id <> p_user_id then
    raise exception 'CONFLICT: resident already has a linked portal account' using errcode = 'P0001';
  end if;

  select email into v_auth_email from auth.users where id = p_user_id;
  if v_auth_email is null then
    raise exception 'NOT_FOUND: auth user not found' using errcode = 'P0001';
  end if;

  update auth.users
  set email_confirmed_at = coalesce(email_confirmed_at, now())
  where id = p_user_id;

  perform public._trusted();

  update public.residents
  set user_id = p_user_id
  where id = p_resident;

  insert into public.profiles (id, full_name, email, phone)
  values (
    p_user_id,
    coalesce(nullif(trim(v_res.full_name), ''), 'Resident'),
    coalesce(nullif(trim(v_res.email), ''), v_auth_email),
    v_res.phone
  )
  on conflict (id) do update
  set full_name = coalesce(nullif(trim(excluded.full_name), ''), public.profiles.full_name),
      email = coalesce(nullif(trim(excluded.email), ''), public.profiles.email),
      phone = coalesce(nullif(trim(excluded.phone), ''), public.profiles.phone);

  update public.tenant_memberships
  set role = 'resident',
      status = case when v_res.status = 'blocked' then 'suspended' else 'active' end,
      display_name = coalesce(nullif(trim(v_res.full_name), ''), display_name)
  where tenant_id = v_res.tenant_id and user_id = p_user_id;

  if not found then
    insert into public.tenant_memberships (tenant_id, user_id, role, status, display_name)
    values (
      v_res.tenant_id,
      p_user_id,
      'resident',
      case when v_res.status = 'blocked' then 'suspended' else 'active' end,
      coalesce(nullif(trim(v_res.full_name), ''), 'Resident')
    );
  end if;

  perform public.write_audit(
    v_res.tenant_id,
    'resident.portal_linked',
    'resident',
    p_resident,
    null,
    jsonb_build_object('user_id', p_user_id)
  );
end $$;

-- Backfill profiles, email_confirmed_at, and tenant_memberships for any already-linked residents.
do $$
declare
  r record;
  v_auth_email text;
begin
  for r in
    select res.*, u.email as auth_email
    from public.residents res
    join auth.users u on u.id = res.user_id
    where res.user_id is not null
  loop
    v_auth_email := r.auth_email;

    update auth.users
    set email_confirmed_at = coalesce(email_confirmed_at, now())
    where id = r.user_id;

    insert into public.profiles (id, full_name, email, phone)
    values (
      r.user_id,
      coalesce(nullif(trim(r.full_name), ''), 'Resident'),
      coalesce(nullif(trim(r.email), ''), v_auth_email),
      r.phone
    )
    on conflict (id) do update
    set full_name = coalesce(nullif(trim(excluded.full_name), ''), public.profiles.full_name),
        email = coalesce(nullif(trim(excluded.email), ''), public.profiles.email),
        phone = coalesce(nullif(trim(excluded.phone), ''), public.profiles.phone);

    update public.tenant_memberships
    set role = 'resident',
        status = case when r.status = 'blocked' then 'suspended' else 'active' end,
        display_name = coalesce(nullif(trim(r.full_name), ''), display_name)
    where tenant_id = r.tenant_id and user_id = r.user_id;

    if not found then
      insert into public.tenant_memberships (tenant_id, user_id, role, status, display_name)
      values (
        r.tenant_id,
        r.user_id,
        'resident',
        case when r.status = 'blocked' then 'suspended' else 'active' end,
        coalesce(nullif(trim(r.full_name), ''), 'Resident')
      );
    end if;
  end loop;
end $$;
