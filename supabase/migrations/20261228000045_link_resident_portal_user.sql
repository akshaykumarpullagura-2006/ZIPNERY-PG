-- Allow authorized owner/manager to link a newly created auth user_id to a resident
-- when provisioning resident portal access from static/Vercel deployments.

create or replace function public.link_resident_portal_user(
  p_resident uuid,
  p_user_id uuid
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_res record;
  v_building uuid;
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

  if not exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'NOT_FOUND: auth user not found' using errcode = 'P0001';
  end if;

  update public.residents
  set user_id = p_user_id
  where id = p_resident;

  perform public.write_audit(
    v_res.tenant_id,
    'resident.portal_linked',
    'resident',
    p_resident,
    null,
    jsonb_build_object('user_id', p_user_id)
  );
end $$;

grant execute on function public.link_resident_portal_user(uuid, uuid) to authenticated;
