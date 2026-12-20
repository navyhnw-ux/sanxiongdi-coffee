-- New writes only. Preserve every historical business row on downgrade.
-- The migration runner must apply this file in one transaction.
create table private.commercial_usage (
  studio_id uuid not null references public.studios(id) on delete cascade,
  period date not null, -- -infinity = current catalogue size, otherwise Shanghai month
  quantity bigint not null check (quantity >= 0),
  primary key (studio_id,period)
);
alter table private.commercial_usage enable row level security;
revoke all on private.commercial_usage from public, anon, authenticated, service_role;

create function private.usage_month_v12() returns date language sql stable set search_path='' as $$
  select date_trunc('month',statement_timestamp() at time zone 'Asia/Shanghai')::date
$$;

lock table public.green_bean_profiles, public.roast_batches in share row exclusive mode;
insert into private.commercial_usage
  select studio_id,'-infinity'::date,count(*) from public.green_bean_profiles group by studio_id
  union all
  select studio_id,private.usage_month_v12(),count(*) from public.roast_batches
  where date_trunc('month',created_at at time zone 'Asia/Shanghai')::date = private.usage_month_v12()
  group by studio_id;

create function private.count_commercial_usage_v12() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  v_period date := case when tg_table_name='roast_batches' then private.usage_month_v12() else '-infinity'::date end;
  v_used bigint;
begin
  if tg_op='DELETE' then
    update private.commercial_usage set quantity=quantity-1
      where studio_id=old.studio_id and period=v_period;
    return old;
  end if;
  -- AFTER INSERT excludes ON CONFLICT UPDATE, counts bulk inserts and rolls
  -- back together with the business mutation. Ignore client-supplied dates.
  insert into private.commercial_usage as u values(new.studio_id,v_period,1)
    on conflict (studio_id,period) do update set quantity=u.quantity+1 returning quantity into v_used;
  if v_used>10 and (select plan='free' from private.studio_membership_effective(new.studio_id)) then
    raise exception 'ENTITLEMENT_REQUIRED:%',tg_table_name using errcode='42501';
  end if;
  return new;
end $$;
create trigger commercial_profile_usage after insert or delete on public.green_bean_profiles
  for each row execute function private.count_commercial_usage_v12();
create trigger commercial_roast_usage after insert on public.roast_batches
  for each row execute function private.count_commercial_usage_v12();

-- Count active ownership, not invitations or employment. Suspended workspaces
-- still occupy a slot. Only a current, non-trial Business grant expands it.
create function private.owner_usage_v12(p_user uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('owned',count(*),'limit',
    case when bool_or(e.plan='business' and e.status in ('active','internal') and s.suspended_at is null)
      then 3 else 1 end)
  from public.studio_members m join public.studios s on s.id=m.studio_id
  cross join lateral private.studio_membership_effective(s.id) e
  where m.user_id=p_user and m.role='owner' and m.status='active' and s.archived_at is null
$$;
create function private.enforce_owner_usage_v12() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_user uuid; v_usage jsonb;
begin
  if tg_table_name='studio_applications' then
    v_user:=new.applicant_id;
  elsif tg_table_name='studios' then
    for v_user in select user_id from public.studio_members where studio_id=new.id
      and status='active' and role='owner' order by user_id loop
      perform 1 from auth.users where id=v_user for update;
      v_usage:=private.owner_usage_v12(v_user);
      if (v_usage->>'owned')::int > (v_usage->>'limit')::int then
        raise exception 'WORKSPACE_LIMIT' using errcode='23514';
      end if;
    end loop;
    return new;
  else
    if new.role<>'owner' or new.status<>'active' then return new; end if;
    if tg_op='UPDATE' and old.role='owner' and old.status='active' and old.user_id=new.user_id then return new; end if;
    v_user:=new.user_id;
  end if;
  perform 1 from auth.users where id=v_user for update;
  v_usage:=private.owner_usage_v12(v_user);
  if (v_usage->>'owned')::int + (tg_table_name='studio_applications')::int > (v_usage->>'limit')::int then
    raise exception 'WORKSPACE_LIMIT' using errcode='23514';
  end if;
  return new;
end $$;
create trigger commercial_application before insert on private.studio_applications
  for each row execute function private.enforce_owner_usage_v12();
create trigger commercial_owner after insert or update of role,status,user_id on public.studio_members
  for each row execute function private.enforce_owner_usage_v12();
create trigger commercial_restore after update of archived_at on public.studios
  for each row when (old.archived_at is not null and new.archived_at is null)
  execute function private.enforce_owner_usage_v12();

create function private.guard_commercial_module_v12() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_plan text; v_status text;
begin
  select plan,status into v_plan,v_status from private.studio_membership_effective(new.studio_id);
  if v_status='internal' or v_plan='business' then return new; end if;
  if tg_table_name='locations' then
    perform 1 from public.studios where id=new.studio_id for update;
    if (select count(*) from public.locations where studio_id=new.studio_id)<=1 then return new; end if;
  elsif tg_argv[0]='lite' and v_plan in ('lite','professional') then return new;
  elsif tg_argv[0]='professional' and v_plan='professional' then return new;
  end if;
  raise exception 'ENTITLEMENT_REQUIRED:%',tg_table_name using errcode='42501';
end $$;
-- Keep cancellation, release and historical reads available after expiry.
do $$
declare t text;
begin
  foreach t in array array['recipes','recipe_versions','recipe_ingredients','cost_entries','stocktakes'] loop
    execute format('create trigger commercial_lite after insert or update on public.%I for each row execute function private.guard_commercial_module_v12(''lite'')',t);
  end loop;
  foreach t in array array['customers','production_runs','production_inputs','production_outputs','orders','order_items','finished_lot_reservations','shipments','shipment_lines'] loop
    execute format('create trigger commercial_pro after insert on public.%I for each row execute function private.guard_commercial_module_v12(''professional'')',t);
  end loop;
end $$;
create trigger commercial_warehouse after insert on public.locations
  for each row execute function private.guard_commercial_module_v12('business');
create trigger commercial_order_progress after update on public.orders
  for each row when (new.status<>'cancelled') execute function private.guard_commercial_module_v12('professional');

create function private.commercial_usage_v12(p_studio_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v_usage jsonb;
begin
  if not private.is_studio_member(p_studio_id) then raise exception 'FORBIDDEN' using errcode='42501'; end if;
  select jsonb_build_object('greenBeans',coalesce(max(quantity) filter(where period='-infinity'),0),
    'monthlyRoasts',coalesce(max(quantity) filter(where period=private.usage_month_v12()),0),
    'members',(select count(*) from public.studio_members where studio_id=p_studio_id and status='active'),
    'memberLimit',private.studio_member_cap_v3(p_studio_id),
    'workspaces',private.owner_usage_v12(auth.uid())) into v_usage
  from private.commercial_usage where studio_id=p_studio_id;
  return v_usage;
end $$;
revoke all on function private.usage_month_v12(),private.count_commercial_usage_v12(),
  private.owner_usage_v12(uuid),private.enforce_owner_usage_v12(),private.guard_commercial_module_v12(),
  private.commercial_usage_v12(uuid) from public,anon,authenticated;
grant execute on function private.commercial_usage_v12(uuid) to authenticated;
create or replace function public.studio_membership_v1(p_studio_id uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
  select private.get_studio_membership(p_studio_id) ||
    jsonb_build_object('usage',private.commercial_usage_v12(p_studio_id))
$$;
