-- =============================================================================
-- H1 S6 候选：重复接受邀请保持幂等，且不得覆盖或降级既有角色。
--
-- 本文件只进仓库。禁止 supabase db push，禁止写 schema_migrations，
-- 禁止对 Staging 或 Production 执行。未应用前，线上函数仍是旧语义。
-- 历史文件 20261116_r82_accept_studio_invite.sql 保持原样，回滚见
-- supabase/rollbacks/20261129_h1_s6_accept_keep_role.rollback.sql。
-- =============================================================================

create or replace function public.accept_studio_invite(p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text := private.current_user_email();
  v_invite public.studio_invites%rowtype;
  v_existing_role text;
  v_role text;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '42501';
  end if;

  if p_token_hash is null or length(trim(p_token_hash)) = 0 then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;

  select * into v_invite
  from public.studio_invites
  where token_hash = p_token_hash
  for update;

  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;

  if v_invite.revoked_at is not null then
    raise exception 'REVOKED' using errcode = 'P0001';
  end if;

  select m.role into v_existing_role
  from public.studio_members m
  where m.studio_id = v_invite.studio_id
    and m.user_id = v_uid;

  -- 同一邀请再次接受：不改角色，回读该工作室里已经存在的角色。
  if v_invite.accepted_at is not null then
    if v_existing_role is null then
      raise exception 'USED' using errcode = 'P0001';
    end if;
    return jsonb_build_object(
      'ok', true,
      'studioId', v_invite.studio_id,
      'role', v_existing_role
    );
  end if;

  if v_invite.expires_at < now() then
    raise exception 'EXPIRED' using errcode = 'P0001';
  end if;

  if v_invite.email is not null
     and length(trim(v_invite.email)) > 0
     and v_email is not null
     and lower(v_email) <> lower(v_invite.email) then
    raise exception 'EMAIL_MISMATCH' using errcode = '42501';
  end if;

  if v_existing_role is not null then
    v_role := v_existing_role;
    update public.studio_members
      set status = 'active',
          last_active_at = now()
    where studio_id = v_invite.studio_id
      and user_id = v_uid;
  else
    v_role := v_invite.role;
    insert into public.studio_members (studio_id, user_id, role, status, last_active_at)
    values (v_invite.studio_id, v_uid, v_invite.role, 'active', now());
  end if;

  update public.studio_invites
  set accepted_at = now()
  where id = v_invite.id
    and accepted_at is null;

  return jsonb_build_object(
    'ok', true,
    'studioId', v_invite.studio_id,
    'role', v_role
  );
end;
$$;

revoke all on function public.accept_studio_invite(text) from public;
revoke all on function public.accept_studio_invite(text) from anon;
grant execute on function public.accept_studio_invite(text) to authenticated;

comment on function public.accept_studio_invite(text) is
  'H1 S6 candidate: re-accept is idempotent and never overwrites an existing studio role. Not applied to Staging or Production in this change.';
