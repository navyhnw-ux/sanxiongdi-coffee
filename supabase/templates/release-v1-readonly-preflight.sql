-- Run using psql against the explicitly approved target. No persistent writes.
\set ON_ERROR_STOP on
begin transaction read only;
set local statement_timeout = '30s';
select current_database() as database_name, current_user as execution_role;
-- Inventory only: no customer rows, tokens, credentials or policy expressions.
select n.nspname as schema_name, c.relname as relation_name,
       c.relrowsecurity as rls_enabled, c.relforcerowsecurity as force_rls,
       has_table_privilege('anon',c.oid,'SELECT') as anon_read,
       has_table_privilege('authenticated',c.oid,'SELECT') as authenticated_read
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname in ('public','storage') and c.relkind in ('r','p')
order by 1,2;
select schemaname, tablename, policyname, roles, cmd
from pg_policies where schemaname in ('public','storage') order by 1,2,3;
select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) as arguments,
       has_function_privilege('anon',p.oid,'EXECUTE') as anon_execute,
       has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname in ('public','private') and p.prosecdef order by 1,2,3;
select pubname, schemaname, tablename from pg_publication_tables
where pubname='supabase_realtime' order by 2,3;
select conrelid::regclass as relation_name, conname, contype
from pg_constraint where not convalidated and connamespace='public'::regnamespace order by 1,2;
\if :{?inspect_storage}
  \if :inspect_storage
    select id, public from storage.buckets order by id;
  \endif
\endif
rollback;
