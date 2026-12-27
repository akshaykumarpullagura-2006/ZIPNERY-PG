-- Allow Platform Super Admin to change/assign the subscription plan (plan_id) for each PG
-- in platform_update_subscription() so the selected plan and its limits apply to that tenant.

create or replace function public.platform_update_subscription(
  p_tenant uuid,
  p_status text,
  p_trial_end timestamptz,
  p_resident_limit integer,
  p_manager_limit integer,
  p_chef_limit integer,
  p_price_override numeric,
  p_plan_id uuid default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_before jsonb;
begin
  perform public._require_platform_admin();
  select to_jsonb(s) into v_before from public.subscriptions s where tenant_id = p_tenant for update;
  if v_before is null then
    raise exception 'NOT_FOUND: subscription not found' using errcode = 'P0001';
  end if;
  if p_resident_limit < 1 or p_manager_limit < 0 or p_chef_limit < 0 then
    raise exception 'VALIDATION_ERROR: limits must be positive' using errcode = 'P0001';
  end if;
  if p_plan_id is not null and not exists (select 1 from public.subscription_plans where id = p_plan_id) then
    raise exception 'NOT_FOUND: subscription plan not found' using errcode = 'P0001';
  end if;

  update public.subscriptions
  set
    plan_id = coalesce(p_plan_id, plan_id),
    status = p_status,
    trial_end = p_trial_end,
    resident_limit = p_resident_limit,
    manager_limit = p_manager_limit,
    chef_limit = p_chef_limit,
    price_override = p_price_override
  where tenant_id = p_tenant;

  perform public.write_audit(
    p_tenant,
    'subscription.updated',
    'subscription',
    (v_before->>'id')::uuid,
    v_before,
    jsonb_build_object(
      'plan_id', coalesce(p_plan_id, (v_before->>'plan_id')::uuid),
      'status', p_status,
      'trial_end', p_trial_end,
      'resident_limit', p_resident_limit,
      'manager_limit', p_manager_limit,
      'chef_limit', p_chef_limit,
      'price_override', p_price_override
    )
  );
end $$;

grant execute on function public.platform_update_subscription(uuid, text, timestamptz, integer, integer, integer, numeric, uuid) to authenticated;
