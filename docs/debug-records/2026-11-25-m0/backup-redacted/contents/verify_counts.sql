-- comparable object counts + content hashes (excluding Supabase-specific ACLs) + row counts
with
o as (
 select 'tables' k, count(*)::text v from pg_class where relnamespace='public'::regnamespace and relkind='r' union all
 select 'views', count(*)::text from pg_class where relnamespace='public'::regnamespace and relkind='v' union all
 select 'columns', count(*)::text from information_schema.columns where table_schema='public' union all
 select 'constraints', count(*)::text from pg_constraint where connamespace='public'::regnamespace union all
 select 'indexes', count(*)::text from pg_indexes where schemaname='public' union all
 select 'policies', count(*)::text from pg_policies where schemaname='public' union all
 select 'functions_public_private', count(*)::text from pg_proc where pronamespace in ('public'::regnamespace,'private'::regnamespace) union all
 select 'triggers_public', count(*)::text from pg_trigger t join pg_class c on c.oid=t.tgrelid where c.relnamespace='public'::regnamespace and not tgisinternal union all
 select 'trigger_auth_users', count(*)::text from pg_trigger t where tgrelid='auth.users'::regclass and not tgisinternal and tgname='on_auth_user_created' union all
 select 'rls_enabled', count(*)::text from pg_class where relnamespace='public'::regnamespace and relkind='r' and relrowsecurity union all
 select 'h_columns', md5(string_agg(format('%s.%s %s %s %s',table_name,column_name,data_type,is_nullable,coalesce(column_default,'')),E'\n' order by table_name,column_name)) from information_schema.columns where table_schema='public' union all
 select 'h_constraints', md5(string_agg(format('%s %s %s',conrelid::regclass,conname,pg_get_constraintdef(oid)),E'\n' order by conrelid::regclass::text,conname)) from pg_constraint where connamespace='public'::regnamespace union all
 select 'h_indexes', md5(string_agg(indexdef,E'\n' order by indexdef)) from pg_indexes where schemaname='public' union all
 select 'h_policies', md5(string_agg(format('%s.%s %s %s %s %s %s',tablename,policyname,permissive,roles,cmd,coalesce(qual,''),coalesce(with_check,'')),E'\n' order by tablename,policyname)) from pg_policies where schemaname='public' union all
 select 'h_function_defs', md5(string_agg(md5(pg_get_functiondef(p.oid)),',' order by p.proname, pg_get_function_identity_arguments(p.oid))) from pg_proc p where pronamespace in ('public'::regnamespace,'private'::regnamespace)
),
r as (
 select 'rows.'||c.relname k, (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', c.relname), false, true, '')))[1]::text v from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='r'
 union all select 'rows.auth.users', count(*)::text from auth.users
 union all select 'rows.auth.identities', count(*)::text from auth.identities
)
select k, v from o union all select k, v from r where v<>'0' or k in ('rows.studios','rows.auth.users') order by 1
