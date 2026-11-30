-- 回滚 H1 S6 候选，恢复 20261116_r82_accept_studio_invite.sql 的函数体。
-- 只作仓库配套。禁止对 Staging 或 Production 执行。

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

  if v_invite.accepted_at is not null then
    raise exception 'USED' using errcode = 'P0001';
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

  insert into public.studio_members (studio_id, user_id, role, status, last_active_at)
  values (
    v_invite.studio_id,
    v_uid,
    v_invite.role,
    'active',
    now()
  )
  on conflict (studio_id, user_id) do update
    set role = excluded.role,
        status = 'active',
        last_active_at = now();

  update public.studio_invites
  set accepted_at = now()
  where id = v_invite.id;

  return jsonb_build_object(
    'ok', true,
    'studioId', v_invite.studio_id,
    'role', v_invite.role
  );
end;
$$;

revoke all on function public.accept_studio_invite(text) from public;
grant execute on function public.accept_studio_invite(text) to authenticated;
