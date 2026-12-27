-- Migration 28: Generate a unique 4-digit PG code (0001, 0002, ...) only when Super Admin approves the PG.

create sequence if not exists public.pg_approval_code_seq start 1;
revoke all on sequence public.pg_approval_code_seq from anon, authenticated;

-- Remove automatic code assignment on tenant creation so unapproved/pending PGs have no code yet.
alter table public.tenants
  alter column tenant_code drop default,
  alter column tenant_code drop not null;

alter table public.tenants
  drop constraint if exists tenants_tenant_code_format;

alter table public.tenants
  add constraint tenants_tenant_code_format
  check (tenant_code is null or tenant_code ~ '^([0-9]{4,}|ZPN-[0-9]{6,})$');

-- Allow trusted approval workflow to assign tenant_code once when it is currently null; immutable afterwards.
create or replace function public.tenants_guard_code()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.tenant_code is distinct from old.tenant_code then
    if old.tenant_code is null and current_setting('app.trusted', true) = 'on' then
      return new;
    end if;
    raise exception 'FORBIDDEN: tenant code cannot be changed' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- Assign the 4-digit code (0001, 0002, ...) when Super Admin approves onboarding.
create or replace function public.platform_review_onboarding(p_request uuid, p_decision text, p_notes text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r record;
  b jsonb;
  v_building uuid;
  v_plan record;
begin
  perform public._require_platform_admin();
  if p_decision not in ('approve','reject','changes_requested') then
    raise exception 'VALIDATION_ERROR: invalid decision' using errcode = 'P0001';
  end if;
  select * into r from public.tenant_onboarding_requests where id = p_request for update;
  if r is null then raise exception 'NOT_FOUND: request not found' using errcode = 'P0001'; end if;
  if r.status = 'approved' and p_decision = 'approve' then return; end if;  -- idempotent
  if r.status not in ('submitted','under_review','changes_requested') then
    raise exception 'CONFLICT: request is already %', r.status using errcode = 'P0001';
  end if;

  perform public._trusted();
  if p_decision = 'approve' then
    update public.tenant_onboarding_requests
      set status = 'approved', review_notes = p_notes, reviewed_by = auth.uid(), reviewed_at = now()
      where id = p_request;
    update public.tenants
      set status = 'active',
          approved_at = now(),
          approved_by = auth.uid(),
          tenant_code = coalesce(tenant_code, lpad(nextval('public.pg_approval_code_seq')::text, 4, '0'))
      where id = r.tenant_id;
    perform public._provision_tenant_defaults(r.tenant_id);

    for b in select * from jsonb_array_elements(r.business_details->'buildings') loop
      insert into public.buildings (tenant_id, name, address, city, status, requested_details, approved_by, approved_at, created_by)
      values (r.tenant_id, trim(b->>'name'), b->>'address', b->>'city', 'active', b, auth.uid(), now(), r.submitted_by)
      on conflict (tenant_id, name) do nothing
      returning id into v_building;
      if v_building is not null then
        perform public._provision_building(r.tenant_id, v_building);
      end if;
    end loop;

    select * into v_plan from public.subscription_plans where is_default and is_active limit 1;
    if v_plan is null then
      raise exception 'CONFLICT: no default subscription plan configured' using errcode = 'P0001';
    end if;
    insert into public.subscriptions (tenant_id, plan_id, status, trial_start, trial_end,
                                      resident_limit, manager_limit, chef_limit)
    values (r.tenant_id, v_plan.id, 'trialing', now(), now() + make_interval(days => v_plan.trial_days),
            v_plan.included_residents, v_plan.max_managers, v_plan.max_chefs)
    on conflict (tenant_id) do nothing;

    perform public.write_audit(r.tenant_id, 'onboarding.approved', 'onboarding_request', p_request);
  elsif p_decision = 'reject' then
    update public.tenant_onboarding_requests
      set status = 'rejected', review_notes = p_notes, reviewed_by = auth.uid(), reviewed_at = now()
      where id = p_request;
    update public.tenants set status = 'rejected' where id = r.tenant_id;
    perform public.write_audit(r.tenant_id, 'onboarding.rejected', 'onboarding_request', p_request);
  else
    update public.tenant_onboarding_requests
      set status = 'changes_requested', review_notes = p_notes, reviewed_by = auth.uid(), reviewed_at = now()
      where id = p_request;
    perform public.write_audit(r.tenant_id, 'onboarding.changes_requested', 'onboarding_request', p_request);
  end if;
end $$;
