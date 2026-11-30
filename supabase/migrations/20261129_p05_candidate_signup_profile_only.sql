-- =============================================================================
-- P-05 候选：普通注册只建 profile，不自动建空 Workspace。
-- 创建 Workspace 只走显式函数 public.create_studio，不由注册触发器调用。
--
-- 尚未在 Staging 验证。不得视为 P-05 完成。
-- 禁止 supabase db push，禁止写 schema_migrations，
-- 禁止对 Staging 或 Production 执行。
-- 回滚：supabase/rollbacks/20261129_p05_candidate_signup_profile_only.rollback.sql
-- =============================================================================

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  sname text;
begin
  sname := coalesce(
    nullif(trim(new.raw_user_meta_data->>'studio_name'), ''),
    '三兄弟工作室'
  );

  insert into public.profiles (id, display_name, studio_name, created_at, updated_at)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)),
    sname,
    now(),
    now()
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke all on function private.handle_new_user() from public;
revoke all on function private.handle_new_user() from anon, authenticated;

-- 显式创建。调用方必须已登录。不从注册触发器进入。
-- 第二个工作室的 MAIN 库位可能因既有 (owner_id, code) 唯一约束被跳过；
-- 那是 P-03，本候选不改唯一键，也不新增 tenants 或 tenant_id。
create or replace function public.create_studio(p_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_name text := nullif(trim(p_name), '');
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = '42501';
  end if;
  if v_name is null then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;

  insert into public.studios (id, name, created_by)
  values (gen_random_uuid(), v_name, v_uid)
  returning id into v_id;

  insert into public.studio_members (studio_id, user_id, role, status)
  values (v_id, v_uid, 'owner', 'active');

  insert into public.locations (id, owner_id, studio_id, code, name, is_default, created_at)
  values (gen_random_uuid()::text, v_uid, v_id, 'MAIN', '主仓', true, now())
  on conflict (owner_id, code) do nothing;

  return jsonb_build_object('ok', true, 'studioId', v_id, 'role', 'owner');
end;
$$;

revoke all on function public.create_studio(text) from public;
revoke all on function public.create_studio(text) from anon;
grant execute on function public.create_studio(text) to authenticated;

comment on function public.create_studio(text) is
  'P-05 candidate explicit studio create. Not staging-verified. Do not treat as done.';
