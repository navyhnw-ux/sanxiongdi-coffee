-- Preserve existing users, members and business rows. Execute after the studio migrations.
alter table public.studios add column if not exists archived_at timestamptz;
alter table public.studios add column if not exists data_owner_id uuid;
update public.studios s set data_owner_id = coalesce(
  (select m.user_id from public.studio_members m where m.studio_id = s.id
    and m.role = 'owner' and m.status = 'active' order by m.created_at, m.id limit 1), s.created_by)
where s.data_owner_id is null;
alter table public.profiles add column if not exists default_studio_id uuid references public.studios(id) on delete set null;
alter table public.studio_invites add column if not exists accepted_by uuid references auth.users(id) on delete set null;
alter table public.studio_invites add column if not exists declined_at timestamptz;

create table private.platform_administrators (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_at timestamptz not null default now()
);
create table private.identity_audit (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  entity_id uuid,
  studio_id uuid,
  created_at timestamptz not null default now()
);
alter table private.platform_administrators enable row level security;
alter table private.identity_audit enable row level security;
revoke all on private.platform_administrators, private.identity_audit from public, anon, authenticated;

create function private.current_live_session()
returns uuid language sql stable security definer set search_path = '' as $$
  select s.id from auth.sessions s
  where s.user_id = auth.uid() and s.id::text = auth.jwt()->>'session_id';
$$;
revoke all on function private.current_live_session() from public;

create function private.identity_enabled(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from auth.users u where u.id = p_user
    and u.email_confirmed_at is not null
    and (u.banned_until is null or u.banned_until <= now())
    and (p_user is distinct from auth.uid() or auth.jwt()->>'session_id' is null
      or private.current_live_session() is not null));
$$;
revoke all on function private.identity_enabled(uuid) from public;

create or replace function private.has_studio_role(p_studio_id uuid, p_roles text[])
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_studio_member(p_studio_id) and exists (
    select 1 from public.studio_members m
    where m.studio_id = p_studio_id and m.user_id = (select auth.uid())
      and m.status = 'active' and m.role = any(p_roles)
  );
$$;

-- New accounts may accept an invitation or create a studio explicitly.
create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id, display_name, studio_name)
  values (new.id, split_part(coalesce(new.email, ''), '@', 1), '工作室')
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke insert, update, delete on public.studios from public, anon, authenticated;
revoke insert, delete on public.studio_members from public, anon, authenticated;
revoke update on public.studio_members from public, anon, authenticated;
grant update (role, status, last_active_at) on public.studio_members to authenticated;
create function private.guard_owner_membership()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_new_owner boolean := tg_op = 'UPDATE' and new.role = 'owner' and new.status = 'active';
begin
  if tg_op = 'UPDATE' and (old.id, old.studio_id, old.user_id) is distinct from (new.id, new.studio_id, new.user_id) then
    raise exception 'IMMUTABLE_MEMBERSHIP' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and old.user_id = v_actor and (old.role, old.status) = (new.role, new.status) then
    return new;
  end if;
  if (old.role = 'owner' or (tg_op = 'UPDATE' and new.role = 'owner'))
      and v_actor is not null
      and not private.has_studio_role(old.studio_id, array['owner']) then
    raise exception 'OWNER_REQUIRED' using errcode = '42501';
  end if;
  if old.role = 'owner' and old.status = 'active' and not v_new_owner then
    -- Update the parent to serialize concurrent removals even at repeatable read.
    update public.studios set updated_at = now() where id = old.studio_id;
    if found and not exists(select 1 from public.studio_members
      where studio_id = old.studio_id and id <> old.id and role = 'owner' and status = 'active'
        and private.identity_enabled(user_id)) then
      raise exception 'LAST_OWNER' using errcode = '23514';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function private.guard_owner_membership() from public;
create trigger authentication_v2_guard_owner before update or delete on public.studio_members
for each row execute function private.guard_owner_membership();
-- Hosted H1 used a trigger to authorize inserts before these became RPC-only.
drop trigger if exists h1_membership_guard on public.studio_members;

create function public.create_studio_v2(p_name text, p_request_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_name text := btrim(p_name);
begin
  if not private.identity_enabled(v_actor) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_request_id is null or v_name is null or length(v_name) not between 1 and 80 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  insert into public.studios(id, name, created_by, data_owner_id)
  values (p_request_id, v_name, v_actor, v_actor) on conflict (id) do nothing;
  if not found then
    if exists(select 1 from public.studios where id = p_request_id and created_by = v_actor and name = v_name)
       and private.has_studio_role(p_request_id, array['owner']) then return p_request_id; end if;
    raise exception 'REQUEST_CONFLICT' using errcode = '23505';
  end if;
  insert into public.studio_members(studio_id, user_id, role) values (p_request_id, v_actor, 'owner');
  insert into public.locations(id, owner_id, studio_id, code, name, is_default)
  values (gen_random_uuid()::text, v_actor, p_request_id, 'MAIN-' || p_request_id::text, '主仓', true);
  insert into private.identity_audit(actor_id, action, studio_id) values (v_actor, 'studio.create', p_request_id);
  return p_request_id;
end;
$$;

create function public.manage_studio_v2(p_studio_id uuid, p_action text, p_target uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_target uuid;
begin
  perform 1 from public.studios where id = p_studio_id for update;
  if not private.identity_enabled(v_actor) or not exists(select 1 from public.studio_members
    where studio_id = p_studio_id and user_id = v_actor and role = 'owner' and status = 'active') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  case p_action
    when 'archive' then update public.studios set archived_at = coalesce(archived_at, now()) where id = p_studio_id;
    when 'restore' then update public.studios set archived_at = null where id = p_studio_id;
    when 'transfer' then
      select user_id into v_target from public.studio_members where studio_id = p_studio_id and id = p_target and status = 'active';
      if v_target is null or v_target = v_actor or not private.identity_enabled(v_target)
        or not private.has_studio_role(p_studio_id, array['owner']) then
        raise exception 'INVALID_INPUT' using errcode = '22023';
      end if;
      update public.studio_members set role = 'owner'
      where studio_id = p_studio_id and user_id = v_target and status = 'active';
      if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
      update public.studio_members set role = 'manager' where studio_id = p_studio_id and user_id = v_actor;
    else raise exception 'INVALID_INPUT' using errcode = '22023';
  end case;
  insert into private.identity_audit(actor_id, action, entity_id, studio_id)
    values (v_actor, 'studio.' || p_action, p_target, p_studio_id);
end;
$$;

-- The token digest is a credential. A direct Data API request may never read it.
revoke select, update, delete on public.studio_invites from public, anon, authenticated;
grant select (id, studio_id, email, role, expires_at, invited_by, accepted_at, revoked_at, declined_at, created_at),
  update (revoked_at) on public.studio_invites to authenticated;
drop policy if exists studio_invites_update on public.studio_invites;
create policy studio_invites_update on public.studio_invites for update to authenticated
using (accepted_at is null and declined_at is null and revoked_at is null
  and private.has_studio_role(studio_id, array['owner','manager']))
with check (revoked_at is not null and private.has_studio_role(studio_id, array['owner','manager']));
drop policy if exists studio_invites_insert on public.studio_invites;
create policy studio_invites_insert on public.studio_invites for insert to authenticated
with check (private.has_studio_role(studio_id,
    case when role = 'manager' then array['owner'] else array['owner','manager'] end)
  and invited_by = auth.uid() and accepted_at is null and accepted_by is null and revoked_at is null
  and declined_at is null and expires_at > now() and expires_at <= now() + interval '7 days 1 minute'
  and email = lower(btrim(email)) and position('@' in email) > 1
  and token_hash ~ '^[0-9a-f]{64}$');
-- Column grants enforce immutability for clients and let the scoped RPC rotate the digest.
drop trigger if exists h1_invite_guard on public.studio_invites;

create function private.respond_to_studio_invite(p_token_hash text, p_accept boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_email text;
  v_invite public.studio_invites%rowtype;
  v_role text;
begin
  if not private.identity_enabled(v_actor) then raise exception 'UNAUTHENTICATED' using errcode = '42501'; end if;
  select lower(btrim(email)) into v_email from auth.users where id = v_actor;
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  select * into v_invite from public.studio_invites where token_hash = p_token_hash for update;
  if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
  if v_email is null or v_email <> lower(btrim(v_invite.email)) then
    raise exception 'EMAIL_MISMATCH' using errcode = '42501';
  end if;
  if v_invite.revoked_at is not null then raise exception 'REVOKED'; end if;
  if v_invite.declined_at is not null then
    if not p_accept then return jsonb_build_object('ok', true); end if;
    raise exception 'REVOKED';
  end if;
  if v_invite.accepted_at is not null then
    if p_accept and v_invite.accepted_by = v_actor and private.is_studio_member(v_invite.studio_id) then
      select role into v_role from public.studio_members where studio_id = v_invite.studio_id and user_id = v_actor;
      return jsonb_build_object('ok', true, 'studioId', v_invite.studio_id, 'role', v_role);
    end if;
    raise exception 'USED';
  end if;
  if v_invite.expires_at <= now() then raise exception 'EXPIRED'; end if;
  perform 1 from public.studios where id = v_invite.studio_id and archived_at is null for update;
  if not found then raise exception 'REVOKED'; end if;
  if p_accept then
    insert into public.studio_members(studio_id, user_id, role, status)
    values(v_invite.studio_id, v_actor, v_invite.role, 'active')
    on conflict(studio_id, user_id) do update set role = excluded.role, status = 'active'
    where public.studio_members.status <> 'active' and public.studio_members.role <> 'owner';
    select role into v_role from public.studio_members
    where studio_id = v_invite.studio_id and user_id = v_actor and status = 'active';
    if not found then raise exception 'REVOKED'; end if;
    update public.studio_invites set accepted_at = now(), accepted_by = v_actor where id = v_invite.id;
  else
    update public.studio_invites set declined_at = now() where id = v_invite.id;
  end if;
  insert into private.identity_audit(actor_id, action, entity_id, studio_id)
    values (v_actor, case when p_accept then 'invite.accept' else 'invite.decline' end, v_invite.id, v_invite.studio_id);
  return jsonb_build_object('ok', true, 'studioId', v_invite.studio_id, 'role', v_role);
end;
$$;
revoke all on function private.respond_to_studio_invite(text, boolean) from public;

create or replace function public.accept_studio_invite(p_token_hash text)
returns jsonb language sql security definer set search_path = '' as $$
  select private.respond_to_studio_invite(p_token_hash, true);
$$;

create function public.decline_studio_invite(p_token_hash text)
returns jsonb language sql security definer set search_path = '' as $$
  select private.respond_to_studio_invite(p_token_hash, false);
$$;

revoke all on function public.create_studio_v2(text, uuid), public.manage_studio_v2(uuid, text, uuid),
  public.accept_studio_invite(text), public.decline_studio_invite(text) from public, anon;
grant execute on function public.create_studio_v2(text, uuid), public.manage_studio_v2(uuid, text, uuid),
  public.accept_studio_invite(text), public.decline_studio_invite(text) to authenticated;

create function public.list_archived_studios_v2()
returns table(id uuid, name text, archived_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.id, s.name, s.archived_at from public.studios s
  join public.studio_members m on m.studio_id = s.id
  where s.archived_at is not null and m.user_id = auth.uid()
    and m.role = 'owner' and m.status = 'active' and private.identity_enabled(m.user_id)
  order by s.name, s.id;
$$;

create function public.set_default_studio_v2(p_studio_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.identity_enabled(auth.uid()) or
     (p_studio_id is not null and not private.is_studio_member(p_studio_id)) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  update public.profiles set default_studio_id = p_studio_id, updated_at = now() where id = auth.uid();
end;
$$;

create function public.account_sessions_v2(p_revoke uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_session uuid := private.current_live_session();
begin
  if not private.identity_enabled(v_actor) or v_session is null then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_revoke is not null then
    if p_revoke = v_session then raise exception 'USE_SIGN_OUT' using errcode = '22023'; end if;
    delete from auth.sessions where id = p_revoke and user_id = v_actor;
    if found then
      insert into private.identity_audit(actor_id, action, entity_id)
        values (v_actor, 'account.session_revoke', p_revoke);
    end if;
  end if;
  return coalesce((select jsonb_agg(row_data order by row_data.created_at desc)
    from (select id, created_at, user_agent, id = v_session as current
          from auth.sessions where user_id = v_actor order by created_at desc limit 100) row_data), '[]'::jsonb);
end;
$$;

create function public.platform_access_v2()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.identity_enabled(auth.uid()) and private.current_live_session() is not null
    and exists(select 1 from private.platform_administrators where user_id = auth.uid());
$$;

create function public.platform_manage_v2(p_action text, p_target uuid default null, p_offset integer default 0)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_result jsonb;
  v_studio uuid;
begin
  if not public.platform_access_v2() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_offset is null or p_offset < 0 or p_offset > 100000 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  case p_action
    when 'overview' then
      select jsonb_build_object('users', (select count(*) from auth.users),
        'studios', (select count(*) from public.studios where archived_at is null),
        'archived', (select count(*) from public.studios where archived_at is not null),
        'activeMembers', (select count(*) from public.studio_members where status = 'active')) into v_result;
    when 'users' then
      select jsonb_agg(x) into v_result from (select id, email, email_confirmed_at, banned_until, created_at
        from auth.users order by created_at desc, id limit 50 offset p_offset) x;
    when 'studios' then
      select jsonb_agg(x) into v_result from (select id, name, archived_at, created_at
        from public.studios order by created_at desc, id limit 50 offset p_offset) x;
    when 'members' then
      if p_target is null then raise exception 'INVALID_INPUT' using errcode = '22023'; end if;
      select jsonb_agg(x) into v_result from (select id, user_id, role, status, created_at
        from public.studio_members where studio_id = p_target order by created_at desc, id limit 50 offset p_offset) x;
    when 'invites' then
      if p_target is null then raise exception 'INVALID_INPUT' using errcode = '22023'; end if;
      select jsonb_agg(x) into v_result from (select id, email, role, expires_at, accepted_at, declined_at, revoked_at
        from public.studio_invites where studio_id = p_target order by created_at desc, id limit 50 offset p_offset) x;
    when 'audit' then
      select jsonb_agg(x) into v_result from (select actor_id, action, entity_id, studio_id, created_at
        from private.identity_audit order by id desc limit 50 offset p_offset) x;
    when 'studio_archive', 'studio_restore' then
      update public.studios set archived_at = case when p_action = 'studio_archive' then coalesce(archived_at, now()) end
        where id = p_target returning id into v_studio;
      if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
      v_result := jsonb_build_object('ok', true);
    when 'member_remove' then
      update public.studio_members set status = 'removed' where id = p_target and role <> 'owner'
        and status = 'active' returning studio_id into v_studio;
      if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
      v_result := jsonb_build_object('ok', true);
    when 'invite_revoke' then
      update public.studio_invites set revoked_at = now() where id = p_target and accepted_at is null
        and declined_at is null and revoked_at is null returning studio_id into v_studio;
      if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
      v_result := jsonb_build_object('ok', true);
    when 'disable', 'enable', 'revoke_sessions' then
      if p_target is null or p_target = v_actor then raise exception 'INVALID_INPUT' using errcode = '22023'; end if;
      -- Platform administrators can't disable or revoke one another through the web console.
      if exists(select 1 from private.platform_administrators where user_id = p_target) then
        raise exception 'FORBIDDEN' using errcode = '42501';
      end if;
      perform 1 from auth.users where id = p_target for update;
      if not found then raise exception 'NOT_FOUND' using errcode = 'P0002'; end if;
      if p_action = 'disable' then
        -- Lock affected studios in a consistent order before checking the owner invariant.
        perform 1 from public.studios s where exists (
          select 1 from public.studio_members m where m.studio_id = s.id
            and m.user_id = p_target and m.role = 'owner' and m.status = 'active'
        ) order by s.id for update;
        if exists (
          select 1 from public.studio_members m where m.user_id = p_target
            and m.role = 'owner' and m.status = 'active' and not exists (
              select 1 from public.studio_members other where other.studio_id = m.studio_id
                and other.user_id <> p_target and other.role = 'owner' and other.status = 'active'
                and private.identity_enabled(other.user_id)
            )
        ) then raise exception 'LAST_OWNER' using errcode = '23514'; end if;
        update auth.users set banned_until = 'infinity'::timestamptz where id = p_target;
      elsif p_action = 'enable' then
        update auth.users set banned_until = null where id = p_target;
      end if;
      if p_action <> 'enable' then delete from auth.sessions where user_id = p_target; end if;
      v_result := jsonb_build_object('ok', true);
    else raise exception 'INVALID_INPUT' using errcode = '22023';
  end case;
  insert into private.identity_audit(actor_id, action, entity_id, studio_id)
    values (v_actor, 'platform.' || p_action,
      case when p_action in ('disable','enable','revoke_sessions','member_remove','invite_revoke') then p_target end,
      coalesce(v_studio, case when p_action in ('members','invites') then p_target end));
  return coalesce(v_result, '[]'::jsonb);
end;
$$;

revoke all on function public.list_archived_studios_v2(), public.set_default_studio_v2(uuid),
  public.account_sessions_v2(uuid), public.platform_access_v2(), public.platform_manage_v2(text, uuid, integer)
  from public, anon;
grant execute on function public.list_archived_studios_v2(), public.set_default_studio_v2(uuid),
  public.account_sessions_v2(uuid), public.platform_access_v2(), public.platform_manage_v2(text, uuid, integer)
  to authenticated;

-- Existing signed access tokens cannot retain studio permissions after session removal.
create or replace function private.is_studio_member(p_studio_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.studio_members m join public.studios s on s.id = m.studio_id
    where m.studio_id = p_studio_id and s.archived_at is null
      and m.user_id = (select auth.uid()) and m.status = 'active'
      and private.identity_enabled(m.user_id)
  );
$$;

create function public.rotate_studio_invite_v2(p_id uuid, p_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_invite public.studio_invites%rowtype;
begin
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;
  select * into v_invite from public.studio_invites where id = p_id for update;
  if not found or not private.has_studio_role(v_invite.studio_id,
    case when v_invite.role = 'manager' then array['owner'] else array['owner','manager'] end) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_invite.accepted_at is not null or v_invite.revoked_at is not null or v_invite.declined_at is not null then
    raise exception 'INVITE_CLOSED' using errcode = '23514';
  end if;
  update public.studio_invites set token_hash = p_hash, expires_at = now() + interval '7 days' where id = p_id;
  insert into private.identity_audit(actor_id, action, entity_id, studio_id)
    values (auth.uid(), 'invite.rotate', p_id, v_invite.studio_id);
  return jsonb_build_object('id', p_id, 'email', v_invite.email);
end;
$$;

create function public.touch_studio_membership_v2(p_studio_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_studio_member(p_studio_id) then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  update public.studio_members set last_active_at = now() where studio_id = p_studio_id
    and user_id = auth.uid() and status = 'active';
end;
$$;

revoke all on function public.rotate_studio_invite_v2(uuid,text), public.touch_studio_membership_v2(uuid)
from public, anon;
grant execute on function public.rotate_studio_invite_v2(uuid,text), public.touch_studio_membership_v2(uuid)
to authenticated;

create function private.audit_identity_row()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'studio_members' and tg_op = 'UPDATE' then
    if (old.role, old.status) is distinct from (new.role, new.status) then
      insert into private.identity_audit(actor_id, action, entity_id, studio_id)
        values (auth.uid(), 'member.change', new.user_id, new.studio_id);
    end if;
  elsif tg_table_name = 'studio_invites' then
    if tg_op = 'INSERT' then
      insert into private.identity_audit(actor_id, action, entity_id, studio_id)
        values (auth.uid(), 'invite.create', new.id, new.studio_id);
    elsif old.revoked_at is null and new.revoked_at is not null then
      insert into private.identity_audit(actor_id, action, entity_id, studio_id)
        values (auth.uid(), 'invite.revoke', new.id, new.studio_id);
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.audit_identity_row() from public;
create trigger authentication_v2_audit_member after update on public.studio_members
for each row execute function private.audit_identity_row();
create trigger authentication_v2_audit_invite after insert or update on public.studio_invites
for each row execute function private.audit_identity_row();

-- Preserve existing data while enforcing tenant scope on new or changed business references.
-- Existing foreign keys still enforce existence and their original ON DELETE/UPDATE behavior.
create function private.require_tenant_reference()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_new jsonb := to_jsonb(new);
  v_old jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) end;
  v_parent text := v_new ->> tg_argv[2];
  v_matches boolean;
begin
  if v_parent is null or (tg_op = 'UPDATE' and
    v_parent is not distinct from v_old ->> tg_argv[2] and
    v_new ->> 'studio_id' is not distinct from v_old ->> 'studio_id') then
    return new;
  end if;
  execute format('select true from %I.%I where %I = $1::%s and studio_id = $2::uuid for key share',
    tg_argv[0], tg_argv[1], tg_argv[3], tg_argv[4])
    into v_matches using v_parent, v_new ->> 'studio_id';
  if v_matches is distinct from true then
    raise exception 'STUDIO_SCOPE_MISMATCH' using errcode = '23514';
  end if;
  return new;
end;
$$;

create function private.prevent_tenant_move()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.studio_id is distinct from new.studio_id then
    raise exception 'STUDIO_SCOPE_IMMUTABLE' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function private.require_tenant_reference(), private.prevent_tenant_move() from public;
do $$
declare
  relation record;
  edge record;
begin
  for relation in
    select c.oid, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = c.oid and a.attname = 'studio_id' and not a.attisdropped
    where n.nspname = 'public' and c.relkind = 'r'
      and c.relname in (
        'inventory_documents', 'inventory_movements', 'inventory_balances', 'locations',
        'goods_receipts', 'goods_receipt_lines', 'green_bean_lots', 'green_bean_profiles',
        'roast_batches', 'roast_batch_lot_links', 'roast_batch_inputs', 'roast_curve_runs',
        'roast_curve_points', 'roasted_lots', 'roaster_machines', 'cupping_sessions',
        'cupping_scores', 'cupping_autofill', 'cupping_templates', 'recipes', 'recipe_versions',
        'recipe_ingredients', 'packaging_boms', 'packaging_bom_lines', 'production_runs',
        'production_run_inputs', 'production_run_outputs', 'orders', 'order_lines',
        'sales_orders', 'sales_order_lines', 'shipments', 'shipment_lines',
        'sales_returns', 'sales_return_lines', 'finished_lots', 'finished_lot_movements',
        'finished_lot_reservations', 'customers', 'products'
      )
  loop
    execute format('create trigger authentication_v2_immutable_tenant before update of studio_id on public.%I
      for each row execute function private.prevent_tenant_move()', relation.relname);
    for edge in
      select k.oid, parent.relname as parent_table, src.attname as source_column, dst.attname as target_column, format_type(dst.atttypid, dst.atttypmod) as target_type
      from pg_constraint k
      join pg_class parent on parent.oid = k.confrelid
      join pg_namespace pn on pn.oid = parent.relnamespace and pn.nspname = 'public'
      join pg_attribute src on src.attrelid = k.conrelid and src.attnum = k.conkey[1]
      join pg_attribute dst on dst.attrelid = k.confrelid and dst.attnum = k.confkey[1]
      where k.conrelid = relation.oid and k.contype = 'f' and cardinality(k.conkey) = 1
        and exists (select 1 from pg_attribute a where a.attrelid = parent.oid
          and a.attname = 'studio_id' and not a.attisdropped)
    loop
      execute format('create trigger %I before insert or update of %I, studio_id on public.%I
        for each row execute function private.require_tenant_reference(%L,%L,%L,%L,%L)',
        'authentication_v2_scope_' || edge.oid, edge.source_column, relation.relname,
        'public', edge.parent_table, edge.source_column, edge.target_column, edge.target_type);
    end loop;
  end loop;
end;
$$;
