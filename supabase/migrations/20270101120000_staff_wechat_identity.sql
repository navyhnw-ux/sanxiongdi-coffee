-- An app-scoped sign-in hint only. No customer, tenant or role grants.
create table private.staff_wechat_links (
  app_id text not null check (app_id ~ '^wx[0-9a-f]{16}$'),
  subject_hash text not null check (subject_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  linked_at timestamptz not null default now(),
  primary key (app_id,subject_hash),
  unique (user_id,app_id)
);
alter table private.staff_wechat_links enable row level security;
revoke all on private.staff_wechat_links from public, anon, authenticated;

-- Called only by the Edge Function after code2session and/or Supabase getUser.
create function public.mp_staff_wechat_link(
  p_action text, p_app_id text, p_subject text, p_actor uuid, p_session uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  target uuid;
  address text;
begin
  if p_app_id is null or p_app_id !~ '^wx[0-9a-f]{16}$' then raise exception 'INVALID_APP'; end if;
  if p_action='resolve' then
    select u.id, u.email into target,address
      from private.staff_wechat_links l join auth.users u on u.id=l.user_id
      where l.app_id=p_app_id and l.subject_hash=p_subject and u.email_confirmed_at is not null
        and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now());
    if target is null or nullif(address,'') is null then return '{"linked":false}'; end if;
    return jsonb_build_object('linked',true,'id',target,'email',address);
  end if;
  if not exists (
    select 1 from auth.users u join auth.sessions s on s.user_id=u.id
    where u.id=p_actor and s.id=p_session and u.email_confirmed_at is not null
      and nullif(u.email,'') is not null and u.deleted_at is null
      and (u.banned_until is null or u.banned_until<=now())
      and (s.not_after is null or s.not_after>now())
  ) then return '{"error":"INVALID_SESSION"}'; end if;
  if p_action='status' then
    return jsonb_build_object('linked',exists(select 1 from private.staff_wechat_links
      where user_id=p_actor and app_id=p_app_id));
  end if;
  if not exists (select 1 from auth.sessions where id=p_session and user_id=p_actor
                 and created_at >= now()-interval '10 minutes') then
    return '{"error":"REAUTH_REQUIRED"}';
  end if;
  if p_action='unbind' then
    delete from private.staff_wechat_links where user_id=p_actor and app_id=p_app_id;
    return '{"linked":false}';
  end if;
  if p_action='bind' and p_subject ~ '^[0-9a-f]{64}$' then
    insert into private.staff_wechat_links(app_id,subject_hash,user_id)
      values(p_app_id,p_subject,p_actor) on conflict do nothing;
    if not exists (select 1 from private.staff_wechat_links where app_id=p_app_id
         and subject_hash=p_subject and user_id=p_actor) then
      return '{"error":"LINK_CONFLICT"}';
    end if;
    return '{"linked":true}';
  end if;
  raise exception 'INVALID_INPUT';
end;
$$;
revoke all on function public.mp_staff_wechat_link(text,text,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.mp_staff_wechat_link(text,text,text,uuid,uuid) to service_role;
