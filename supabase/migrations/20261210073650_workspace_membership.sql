-- Subscription state is independent of studio membership and employee roles.
create table private.studio_plans (
  code text primary key check (code in ('free','professional','business')),
  core_write boolean not null,
  counter boolean not null,
  storefront boolean not null
);
insert into private.studio_plans values
  ('free',true,false,false),
  ('professional',true,true,false),
  ('business',true,true,true);

create table private.studio_membership_config (
  singleton boolean primary key default true check (singleton),
  trial_days integer not null check (trial_days between 0 and 90)
);
insert into private.studio_membership_config (trial_days) values (14);

create table private.studio_trials (
  studio_id uuid primary key references public.studios(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at)
);

create table private.studio_access_grants (
  studio_id uuid not null references public.studios(id) on delete cascade,
  source text not null check (source in ('subscription','internal')),
  plan text not null references private.studio_plans(code) check (plan <> 'free'),
  ends_at timestamptz,
  revoked_at timestamptz,
  primary key (studio_id, source),
  check (source = 'internal' or ends_at is not null)
);

alter table private.studio_plans enable row level security;
alter table private.studio_membership_config enable row level security;
alter table private.studio_trials enable row level security;
alter table private.studio_access_grants enable row level security;
revoke all on private.studio_plans, private.studio_membership_config, private.studio_trials,
  private.studio_access_grants from public, anon, authenticated;

create function private.studio_membership_effective(p_studio_id uuid)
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
    select p.plan, 'expired', p.ends_at, 4 from periods p
      where p.ends_at <= statement_timestamp()
    union all
    select 'free', 'free', null, 5
  ) ranked order by ranked.priority, ranked.ends_at desc limit 1;
$$;

create function private.studio_has_capability(p_studio_id uuid, p_capability text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case
      when p_capability in ('historyRead','basicExport') then true
      when e.status = 'expired' then false
      when p_capability = 'coreWrite' then p.core_write
      when p_capability = 'counter' then p.core_write and p.counter
      when p_capability = 'storefront' then p.core_write and p.storefront
      else false
    end
    from public.studios s cross join private.studio_membership_effective(p_studio_id) e
    join private.studio_plans p on p.code = e.plan
    where s.id = p_studio_id and s.archived_at is null
  ), false);
$$;

-- Only this scoped helper is available to direct authenticated RLS writes.
create function private.studio_member_can_write(p_studio_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and private.is_studio_member(p_studio_id)
    and private.studio_has_capability(p_studio_id, 'coreWrite');
$$;

create function private.get_studio_membership(p_studio_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_role text;
  v_studio_name text;
  v_days integer;
  v_eligible boolean;
  v_effective record;
begin
  if auth.uid() is null or not private.is_studio_member(p_studio_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select role into v_role from public.studio_members
    where user_id = auth.uid() and studio_id = p_studio_id and status = 'active';
  select s.name into v_studio_name from public.studios s where s.id = p_studio_id;
  select trial_days into v_days from private.studio_membership_config;
  select * into v_effective from private.studio_membership_effective(p_studio_id);
  v_eligible := v_role = 'owner' and v_days > 0 and v_effective.status = 'free'
    and not exists (select 1 from private.studio_trials where studio_id = p_studio_id)
    and not exists (select 1 from private.studio_access_grants where studio_id = p_studio_id);
  return jsonb_build_object(
    'studioId', p_studio_id, 'studioName', v_studio_name, 'role', v_role,
    'plan', v_effective.plan, 'status', v_effective.status, 'endsAt', v_effective.ends_at,
    'trialAvailable', v_eligible, 'trialDays', v_days,
    'capabilities', jsonb_build_object(
      'coreWrite', private.studio_has_capability(p_studio_id, 'coreWrite'),
      'counter', private.studio_has_capability(p_studio_id, 'counter'),
      'storefront', private.studio_has_capability(p_studio_id, 'storefront'),
      'historyRead', true, 'basicExport', true
    )
  );
end;
$$;

create function private.start_studio_trial(p_studio_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_current jsonb;
  v_started timestamptz := statement_timestamp();
begin
  if auth.uid() is null or not private.has_studio_role(p_studio_id, array['owner']) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  perform 1 from public.studios where id = p_studio_id for update;
  -- Recheck after waiting for studio archive, ownership change or grant.
  if not private.has_studio_role(p_studio_id, array['owner']) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  v_current := private.get_studio_membership(p_studio_id);
  if v_current->>'status' = 'trial' then return v_current; end if;
  if v_current->>'trialAvailable' <> 'true' then
    raise exception 'TRIAL_UNAVAILABLE' using errcode = '23514';
  end if;
  insert into private.studio_trials (studio_id, starts_at, ends_at)
    values (p_studio_id, v_started,
      v_started + make_interval(days => (v_current->>'trialDays')::integer))
    on conflict (studio_id) do nothing;
  if found then
    insert into private.identity_audit (actor_id, action, studio_id)
      values (auth.uid(), 'membership.trial.start', p_studio_id);
  end if;
  return private.get_studio_membership(p_studio_id);
end;
$$;

create function private.manage_studio_membership(p_action text, p_payload jsonb)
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
  when 'setPlan' then
    v_plan := p_payload->>'plan';
    select to_jsonb(p) into v_before from private.studio_plans p where code = v_plan for update;
    if not found then raise exception 'INVALID_INPUT' using errcode = '22023'; end if;
    update private.studio_plans p set
      core_write = (p_payload->>'coreWrite')::boolean,
      counter = (p_payload->>'counter')::boolean,
      storefront = (p_payload->>'storefront')::boolean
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
      if v_plan is null or v_plan not in ('professional','business')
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

alter table private.identity_audit add column membership_change jsonb;

-- Exposed entry points run as invoker. The private implementation authorizes every call.
create function public.studio_membership_v1(p_studio_id uuid)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.get_studio_membership(p_studio_id); $$;
create function public.studio_trial_start_v1(p_studio_id uuid)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.start_studio_trial(p_studio_id); $$;
create function public.platform_membership_v1(p_action text, p_payload jsonb)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.manage_studio_membership(p_action, p_payload); $$;

revoke all on function private.studio_membership_effective(uuid), private.studio_has_capability(uuid,text),
  private.studio_member_can_write(uuid), private.get_studio_membership(uuid), private.start_studio_trial(uuid),
  private.manage_studio_membership(text,jsonb), public.studio_membership_v1(uuid),
  public.studio_trial_start_v1(uuid), public.platform_membership_v1(text,jsonb)
  from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.studio_member_can_write(uuid), private.get_studio_membership(uuid),
  private.start_studio_trial(uuid), private.manage_studio_membership(text,jsonb),
  public.studio_membership_v1(uuid), public.studio_trial_start_v1(uuid),
  public.platform_membership_v1(text,jsonb) to authenticated;

-- Restrictive policies combine the entitlement with existing tenant and employee-role policies.
-- The trigger additionally covers security-definer and service-role mutation entry points.
create function private.guard_business_entitlement()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_studio uuid := case when tg_op = 'DELETE' then old.studio_id else new.studio_id end;
begin
  -- A studio can provision its single default location even on a read-only free plan.
  if tg_table_name = 'locations' and tg_op = 'INSERT' then
    if new.is_default and new.code = 'MAIN-' || v_studio::text
      and not exists (select 1 from public.locations where studio_id = v_studio) then
      return new;
    end if;
  end if;
  if v_studio is not null
     and exists (select 1 from public.studios where id = v_studio)
     and not private.studio_has_capability(v_studio, 'coreWrite') then
    raise exception 'ENTITLEMENT_REQUIRED' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function private.guard_business_entitlement() from public, anon, authenticated;

do $$
declare v_table text;
begin
  for v_table in
    select distinct p.tablename from pg_catalog.pg_policies p
    where p.schemaname = 'public' and p.cmd in ('ALL','INSERT','UPDATE','DELETE')
      and (p.qual like '%has_studio_role(studio_id%' or p.with_check like '%has_studio_role(studio_id%')
      and p.tablename not in ('studio_members','studio_invites')
  loop
    execute format('create policy membership_insert on public.%I as restrictive for insert to authenticated with check (private.studio_member_can_write(studio_id))', v_table);
    execute format('create policy membership_update on public.%I as restrictive for update to authenticated using (private.studio_member_can_write(studio_id)) with check (private.studio_member_can_write(studio_id))', v_table);
    execute format('create policy membership_delete on public.%I as restrictive for delete to authenticated using (private.studio_member_can_write(studio_id))', v_table);
    execute format('create trigger guard_business_entitlement before insert or update or delete on public.%I for each row execute function private.guard_business_entitlement()', v_table);
  end loop;
end;
$$;

-- Guard RPC behaviors including replay and failure responses ahead of any ledger writes.
create or replace function private.r82_require_writer(p_studio_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'UNAUTHENTICATED' using errcode = '42501'; end if;
  if not private.has_studio_role(p_studio_id, array['owner','manager','roaster']) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if not private.studio_has_capability(p_studio_id, 'coreWrite') then
    raise exception 'ENTITLEMENT_REQUIRED' using errcode = '42501';
  end if;
end;
$$;
revoke all on function private.r82_require_writer(uuid) from public, anon, authenticated;

-- Review branches with the consumer gateway already installed gate creation in the
-- same transaction that inserts the actual order, including direct RPC requests.
create function private.guard_storefront_order()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not private.studio_has_capability(new.studio_id, 'storefront') then
    raise exception 'ENTITLEMENT_REQUIRED' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_storefront_order() from public, anon, authenticated;
do $$
begin
  if to_regclass('public.mp_orders') is not null then
    create trigger guard_storefront_order before insert on public.mp_orders
      for each row execute function private.guard_storefront_order();
  end if;
end;
$$;
