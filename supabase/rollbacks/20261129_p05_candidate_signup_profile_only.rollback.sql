-- 回滚 P-05 候选：恢复 20261115_studios_members.sql 里会自动建工作室的 handle_new_user，
-- 并删除尚未授权的 create_studio。禁止对 Staging 或 Production 执行。

drop function if exists public.create_studio(text);

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  sid uuid;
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

  insert into public.studios (id, name, created_by)
  values (gen_random_uuid(), sname, new.id)
  returning id into sid;

  insert into public.studio_members (studio_id, user_id, role, status)
  values (sid, new.id, 'owner', 'active')
  on conflict (studio_id, user_id) do nothing;

  insert into public.locations (id, owner_id, studio_id, code, name, is_default, created_at)
  values (gen_random_uuid()::text, new.id, sid, 'MAIN', '主仓', true, now())
  on conflict (owner_id, code) do nothing;

  return new;
end;
$$;

revoke all on function private.handle_new_user() from public;
revoke all on function private.handle_new_user() from anon, authenticated;
