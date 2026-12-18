-- Consumer identity writes are invoked only by the trusted gateway after code2session.
create function public.mp_issue_wechat_session(
  p_storefront_id text, p_app_id text, p_openid text, p_unionid text, p_nickname text,
  p_token_hash text, p_refresh_hash text
) returns table (account_id text, nickname text, preview_subject text, expires_at timestamptz)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  store public.mp_storefronts%rowtype;
  customer public.mp_customer_accounts%rowtype;
  expiry timestamptz := now() + interval '2 hours';
begin
  if p_openid is null or length(p_openid) not between 1 and 128
     or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or p_refresh_hash is null or p_refresh_hash !~ '^[0-9a-f]{64}$' then
    return;
  end if;

  select sf.* into store from public.mp_storefronts sf
   where sf.id = p_storefront_id and sf.wechat_app_id = p_app_id and sf.status = 'active'
   for share;
  if not found then return; end if;

  insert into public.mp_customer_accounts (id, studio_id, owner_id, storefront_id, wx_openid, wx_unionid, nickname)
    values ('cus_' || replace(gen_random_uuid()::text, '-', ''), store.studio_id, store.owner_id,
            store.id, p_openid, p_unionid, p_nickname)
  on conflict (storefront_id, wx_openid) where wx_openid is not null do nothing;

  select a.* into customer from public.mp_customer_accounts a
   where a.storefront_id = store.id and a.wx_openid = p_openid and a.disabled_at is null
     and a.studio_id = store.studio_id and a.owner_id = store.owner_id
   for share;
  if not found then return; end if;

  insert into public.mp_customer_sessions
    (token_hash, refresh_hash, account_id, studio_id, owner_id, storefront_id, expires_at, refresh_expires_at)
    values (p_token_hash, p_refresh_hash, customer.id, store.studio_id, store.owner_id, store.id,
            expiry, now() + interval '30 days');
  return query select customer.id, customer.nickname, customer.preview_subject, expiry;
end;
$$;

create function public.mp_rotate_customer_session(
  p_old_refresh_hash text, p_new_token_hash text, p_new_refresh_hash text
) returns table (account_id text, nickname text, preview_subject text, expires_at timestamptz)
language sql
security invoker
set search_path = ''
as $$
  update public.mp_customer_sessions s
     set token_hash = p_new_token_hash,
         refresh_hash = p_new_refresh_hash,
         expires_at = now() + interval '2 hours',
         refresh_expires_at = now() + interval '30 days'
    from public.mp_customer_accounts a, public.mp_storefronts sf
   where s.refresh_hash = p_old_refresh_hash and s.revoked_at is null and s.refresh_expires_at > now()
     and p_new_token_hash ~ '^[0-9a-f]{64}$' and p_new_refresh_hash ~ '^[0-9a-f]{64}$'
     and p_new_refresh_hash <> p_old_refresh_hash and p_new_token_hash <> s.token_hash
     and (a.id, a.storefront_id, a.studio_id, a.owner_id) = (s.account_id, s.storefront_id, s.studio_id, s.owner_id)
     and (sf.id, sf.studio_id, sf.owner_id) = (s.storefront_id, s.studio_id, s.owner_id)
     and a.disabled_at is null and sf.status = 'active'
  returning a.id, a.nickname, a.preview_subject, s.expires_at;
$$;

create function public.mp_revoke_customer_session(p_token_hash text)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  with revoked as (
    update public.mp_customer_sessions s set revoked_at = now()
     where s.token_hash = p_token_hash and s.revoked_at is null
     returning 1
  )
  select true from (select count(*) from revoked) outcome;
$$;

revoke all on function public.mp_issue_wechat_session(text,text,text,text,text,text,text) from public, anon, authenticated;
revoke all on function public.mp_rotate_customer_session(text,text,text) from public, anon, authenticated;
revoke all on function public.mp_revoke_customer_session(text) from public, anon, authenticated;
grant execute on function public.mp_issue_wechat_session(text,text,text,text,text,text,text) to service_role;
grant execute on function public.mp_rotate_customer_session(text,text,text) to service_role;
grant execute on function public.mp_revoke_customer_session(text) to service_role;
