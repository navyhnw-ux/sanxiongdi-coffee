-- Run with psql against the explicitly selected database as its operator.
-- Supply -v target_user_id=<verified-auth-uuid> after verifying the user in Auth.
begin;
with granted as (
  insert into private.platform_administrators(user_id)
  select id from auth.users
  where id = :'target_user_id'::uuid and email_confirmed_at is not null
    and (banned_until is null or banned_until <= now())
  on conflict (user_id) do nothing
  returning user_id
)
insert into private.identity_audit(action, entity_id)
select 'platform.bootstrap_grant', user_id from granted;
select user_id, granted_at from private.platform_administrators where user_id = :'target_user_id'::uuid;
commit;
