-- Keep existing memberships and grants. Invitation and activation limits use
-- the existing studio_member_cap_v3 enforcement path.
alter table private.studio_plans drop constraint studio_plans_code_check;
alter table private.studio_plans add constraint studio_plans_code_check
  check (code in ('free','lite','professional','business'));
insert into private.studio_plans(code,core_write,counter,storefront,member_limit,price_minor)
  values ('lite',true,false,false,1,3900);
update private.studio_plans set
  member_limit = case code when 'professional' then 5 when 'business' then 15 else 1 end,
  price_minor = case code when 'professional' then 9900 when 'business' then 29900 else 0 end
where code in ('free','professional','business');

create or replace function private.manage_studio_membership(p_action text, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_studio uuid;
  v_source text;
  v_name text;
  v_plan text;
  v_ends timestamptz;
  v_before jsonb;
  v_after jsonb;
begin
  if auth.uid() is null or not public.platform_access_v2() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  case p_action
  when 'config' then
    return jsonb_build_object(
      'trialDays', (select trial_days from private.studio_membership_config),
      'inviteHours', (select invite_hours from private.studio_membership_config),
      'plans', (select jsonb_agg(to_jsonb(p) order by p.code) from private.studio_plans p));
  when 'studio' then
    v_studio := (p_payload->>'studioId')::uuid;
    select name into v_name from public.studios where id = v_studio;
    if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
    return jsonb_build_object('name', v_name,
      'grants', coalesce((select jsonb_agg(to_jsonb(g) order by g.source)
        from private.studio_access_grants g where g.studio_id = v_studio), '[]'::jsonb),
      'trial', (select to_jsonb(t) from private.studio_trials t where t.studio_id = v_studio));
  when 'setTrialDays' then
    select to_jsonb(c) into v_before from private.studio_membership_config c for update;
    update private.studio_membership_config c set trial_days = (p_payload->>'trialDays')::integer
      returning to_jsonb(c) into v_after;
  when 'setInviteHours' then
    select to_jsonb(c) into v_before from private.studio_membership_config c for update;
    update private.studio_membership_config c set invite_hours = (p_payload->>'inviteHours')::integer
      returning to_jsonb(c) into v_after;
  when 'setPlan' then
    v_plan := p_payload->>'plan';
    select to_jsonb(p) into v_before from private.studio_plans p where code = v_plan for update;
    if not found then raise exception 'INVALID_INPUT' using errcode = '22023'; end if;
    update private.studio_plans p set
      core_write = (p_payload->>'coreWrite')::boolean,
      counter = (p_payload->>'counter')::boolean,
      storefront = (p_payload->>'storefront')::boolean,
      member_limit = coalesce((p_payload->>'memberLimit')::integer, p.member_limit),
      price_minor = case when p_payload ? 'priceMinor' then (p_payload->>'priceMinor')::integer else p.price_minor end
      where code = v_plan returning to_jsonb(p) into v_after;
  when 'grant', 'revoke' then
    v_studio := (p_payload->>'studioId')::uuid;
    v_source := p_payload->>'source';
    v_plan := p_payload->>'plan';
    v_ends := (p_payload->>'endsAt')::timestamptz;
    perform 1 from public.studios where id = v_studio and archived_at is null for update;
    if not found or v_source is null or v_source not in ('internal','subscription') then
      raise exception 'INVALID_INPUT' using errcode = '22023';
    end if;
    select to_jsonb(g) into v_before from private.studio_access_grants g
      where g.studio_id = v_studio and g.source = v_source;
    if p_action = 'grant' then
      if v_plan is null or v_plan not in ('lite','professional','business')
        or (v_source = 'subscription' and v_ends is null)
        or coalesce(v_ends <= statement_timestamp() or not isfinite(v_ends), false) then
        raise exception 'INVALID_INPUT' using errcode = '22023';
      end if;
      insert into private.studio_access_grants as g (studio_id, source, plan, ends_at)
        values (v_studio, v_source, v_plan, v_ends)
        on conflict (studio_id, source) do update set
          plan = excluded.plan, ends_at = excluded.ends_at, revoked_at = null
        returning to_jsonb(g) into v_after;
    else
      update private.studio_access_grants g set revoked_at = coalesce(g.revoked_at, statement_timestamp())
        where g.studio_id = v_studio and g.source = v_source returning to_jsonb(g) into v_after;
      if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
    end if;
  else raise exception 'INVALID_INPUT' using errcode = '22023';
  end case;
  insert into private.identity_audit(actor_id, action, studio_id, membership_change)
    values (auth.uid(), 'membership.' || p_action, v_studio,
      jsonb_build_object('before', v_before, 'after', v_after));
  return jsonb_build_object('updated', true);
end;
$$;

-- Retain expired status and date for renewal while enforcing Free capabilities.
create or replace function private.studio_membership_effective(p_studio_id uuid)
returns table (plan text, status text, ends_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with periods as (
    select g.plan, case g.source when 'internal' then 'internal' else 'active' end as status,
      g.ends_at, case g.source when 'internal' then 1 else 2 end as priority
    from private.studio_access_grants g where g.studio_id = p_studio_id and g.revoked_at is null
    union all
    select 'business', 'trial', t.ends_at, 3
    from private.studio_trials t where t.studio_id = p_studio_id
  )
  select ranked.plan, ranked.status, ranked.ends_at from (
    select p.plan, p.status, p.ends_at, p.priority from periods p
      where p.ends_at is null or p.ends_at > statement_timestamp()
    union all
    select 'free', 'expired', p.ends_at, 4 from periods p
      where p.ends_at <= statement_timestamp()
    union all
    select 'free', 'free', null, 5
  ) ranked order by ranked.priority, ranked.ends_at desc limit 1;
$$;

create or replace function private.studio_has_capability(p_studio_id uuid, p_capability text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case
      when p_capability in ('historyRead','basicExport') then true
      when e.status = 'internal' then p_capability in ('coreWrite','counter','storefront')
      when p_capability = 'coreWrite' then p.core_write
      when p_capability = 'counter' then p.core_write and p.counter
      when p_capability = 'storefront' then p.core_write and p.storefront
      else false
    end
    from public.studios s cross join private.studio_membership_effective(p_studio_id) e
    join private.studio_plans p on p.code = e.plan
    where s.id = p_studio_id and s.archived_at is null and s.suspended_at is null
  ), false);
$$;
