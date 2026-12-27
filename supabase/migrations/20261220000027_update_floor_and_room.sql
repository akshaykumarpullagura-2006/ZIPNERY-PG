-- Migration 27: Trusted RPCs to edit existing floors (number/name) and rooms (floor/room_number).
-- `rooms_guard_trg` requires `app.trusted = 'on'` for `floor_id` changes, so room moves must go through a trusted RPC.

create or replace function public.update_floor(
  p_floor uuid,
  p_floor_number integer,
  p_name text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_f record;
  v_tenant uuid;
begin
  select * into v_f from public.floors where id = p_floor for update;
  if v_f is null then
    raise exception 'NOT_FOUND: floor not found' using errcode = 'P0001';
  end if;
  v_tenant := public._require_building(v_f.building_id, array['owner', 'manager']);

  if p_floor_number is null or p_floor_number < 0 or p_floor_number > 100 then
    raise exception 'VALIDATION_ERROR: invalid floor number' using errcode = 'P0001';
  end if;

  update public.floors
  set floor_number = p_floor_number,
      name = coalesce(nullif(trim(p_name), ''), case when p_floor_number = 0 then 'Ground Floor' else 'Floor ' || p_floor_number end),
      updated_at = now()
  where id = p_floor;

  perform public.write_audit(
    v_tenant,
    'floor.updated',
    'floor',
    p_floor,
    jsonb_build_object('floor_number', v_f.floor_number, 'name', v_f.name),
    jsonb_build_object('floor_number', p_floor_number, 'name', p_name)
  );
exception when unique_violation then
  raise exception 'CONFLICT: floor % already exists in this building', p_floor_number using errcode = 'P0001';
end $$;

create or replace function public.update_room(
  p_room uuid,
  p_floor uuid,
  p_room_number text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_r record;
  v_f record;
  v_tenant uuid;
  v_num text := trim(coalesce(p_room_number, ''));
begin
  if length(v_num) = 0 then
    raise exception 'VALIDATION_ERROR: room number is required' using errcode = 'P0001';
  end if;

  select * into v_r from public.rooms where id = p_room for update;
  if v_r is null then
    raise exception 'NOT_FOUND: room not found' using errcode = 'P0001';
  end if;
  v_tenant := public._require_building(v_r.building_id, array['owner', 'manager']);

  select * into v_f from public.floors where id = p_floor;
  if v_f is null or v_f.tenant_id <> v_r.tenant_id or v_f.building_id <> v_r.building_id then
    raise exception 'VALIDATION_ERROR: selected floor does not belong to this building' using errcode = 'P0001';
  end if;

  perform public._trusted();

  update public.rooms
  set floor_id = p_floor,
      room_number = v_num
  where id = p_room;

  if p_floor is distinct from v_r.floor_id then
    update public.admissions
    set floor_id = p_floor
    where room_id = p_room;
  end if;

  perform public.write_audit(
    v_tenant,
    'room.updated',
    'room',
    p_room,
    jsonb_build_object('floor_id', v_r.floor_id, 'room_number', v_r.room_number),
    jsonb_build_object('floor_id', p_floor, 'room_number', v_num)
  );
exception when unique_violation then
  raise exception 'CONFLICT: room % already exists in this building', v_num using errcode = 'P0001';
end $$;

grant execute on function public.update_floor(uuid, integer, text) to authenticated;
grant execute on function public.update_room(uuid, uuid, text) to authenticated;
