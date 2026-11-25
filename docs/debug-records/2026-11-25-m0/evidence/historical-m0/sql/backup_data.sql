-- STAGING logical data backup (read-only): every public table as JSON + synthetic auth rows
select 'public.'||c.relname as tbl,
  (xpath('/row/j/text()', query_to_xml(format('select coalesce(json_agg(t order by 1),''[]'')::text as j from (select * from public.%I) t', c.relname), false, true, '')))[1]::text as rows
from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='r'
union all
select 'auth.users', (select coalesce(json_agg(t),'[]')::text from (select instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at from auth.users order by id) t)
union all
select 'auth.identities', (select coalesce(json_agg(t),'[]')::text from (select id,user_id,provider_id,provider,identity_data,created_at,updated_at from auth.identities order by user_id) t)
order by 1
