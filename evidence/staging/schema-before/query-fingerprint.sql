-- Read-only structural fingerprint (no row data). Schemas: public, private (+ auth.users triggers, storage metadata)
with
tabs as (select c.relname::text k from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r'),
cols as (select format('%s.%s %s null=%s def=%s', table_name, column_name, data_type, is_nullable, coalesce(column_default,'')) k from information_schema.columns where table_schema='public'),
cons as (select format('%s %s %s', conrelid::regclass, conname, pg_get_constraintdef(oid)) k from pg_constraint where connamespace='public'::regnamespace),
idx as (select indexdef k from pg_indexes where schemaname='public'),
pol as (select format('%s.%s %s %s %s %s %s', tablename, policyname, permissive, roles, cmd, coalesce(qual,''), coalesce(with_check,'')) k from pg_policies where schemaname in ('public','storage')),
fns as (select format('%s.%s(%s) secdef=%s cfg=%s acl=%s md5=%s', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid), p.prosecdef, p.proconfig, p.proacl, md5(pg_get_functiondef(p.oid))) k from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private')),
trg as (select format('%s %s %s', tgrelid::regclass, tgname, md5(pg_get_triggerdef(t.oid))) k from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where not t.tgisinternal and (n.nspname in ('public','private') or (n.nspname='auth' and c.relname='users'))),
grt as (select format('%s %s %s %s', table_schema, table_name, grantee, privilege_type) k from information_schema.role_table_grants where table_schema in ('public','private') and grantee in ('anon','authenticated','public','PUBLIC','service_role')),
vws as (select format('%s %s opts=%s', c.relname, md5(pg_get_viewdef(c.oid)), c.reloptions) k from pg_class c where c.relnamespace='public'::regnamespace and c.relkind in ('v','m')),
rls as (select format('%s rls=%s force=%s', relname, relrowsecurity, relforcerowsecurity) k from pg_class where relnamespace='public'::regnamespace and relkind='r'),
stg as (select 'bucket '||id k from storage.buckets union all select 'object '||bucket_id from storage.objects),
fps as (
 select 'tables' cat, count(*) n, md5(string_agg(k, E'\n' order by k)) h from tabs union all
 select 'columns', count(*), md5(string_agg(k, E'\n' order by k)) from cols union all
 select 'constraints', count(*), md5(string_agg(k, E'\n' order by k)) from cons union all
 select 'indexes', count(*), md5(string_agg(k, E'\n' order by k)) from idx union all
 select 'policies', count(*), md5(string_agg(k, E'\n' order by k)) from pol union all
 select 'functions', count(*), md5(string_agg(k, E'\n' order by k)) from fns union all
 select 'triggers', count(*), md5(string_agg(k, E'\n' order by k)) from trg union all
 select 'table_grants', count(*), md5(string_agg(k, E'\n' order by k)) from grt union all
 select 'views', count(*), md5(string_agg(k, E'\n' order by k)) from vws union all
 select 'rls_flags', count(*), md5(string_agg(k, E'\n' order by k)) from rls union all
 select 'storage_buckets_objects', count(*), md5(coalesce(string_agg(k, E'\n' order by k),'')) from stg
)
select * from fps order by cat;
