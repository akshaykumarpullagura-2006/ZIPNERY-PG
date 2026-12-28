-- Allow authorized owner/manager to update an existing linked resident's portal password
-- when running on static/Vercel deployments without a Node API backend.

create or replace function public.reset_resident_portal_password(
  p_resident uuid,
  p_new_password text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_res record;
  v_building uuid;
begin
  if p_new_password is null or length(trim(p_new_password)) < 6 then
    raise exception 'VALIDATION: password must be at least 6 characters' using errcode = 'P0001';
  end if;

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

  if v_res.user_id is null then
    raise exception 'NOT_FOUND: resident has no linked portal account' using errcode = 'P0001';
  end if;

  update auth.users
  set encrypted_password = extensions.crypt(p_new_password, extensions.gen_salt('bf')),
      updated_at = now()
  where id = v_res.user_id;

  if not found then
    raise exception 'NOT_FOUND: auth user not found' using errcode = 'P0001';
  end if;

  perform public.write_audit(
    v_res.tenant_id,
    'resident.portal_password_updated',
    'resident',
    p_resident,
    null,
    jsonb_build_object('user_id', v_res.user_id)
  );
end $$;

grant execute on function public.reset_resident_portal_password(uuid, text) to authenticated;
