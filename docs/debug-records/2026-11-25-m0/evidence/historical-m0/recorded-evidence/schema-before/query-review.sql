-- Read-only review metrics (0.3)
with bt as (
  select c.oid, c.relname from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='r'
    and exists (select 1 from pg_attribute a where a.attrelid=c.oid and a.attname='studio_id' and not a.attisdropped)
    and c.relname not in ('studios','studio_members','studio_invites')
)
select
 (select count(*) from pg_class where relnamespace='public'::regnamespace and relkind='r') public_tables,
 (select count(*) from pg_class where relnamespace='public'::regnamespace and relkind in ('v','m')) public_views,
 (select count(*) from bt) tables_with_studio_id,
 (select count(*) from bt join pg_attribute a on a.attrelid=bt.oid and a.attname='studio_id' where not a.attnotnull) studio_id_nullable,
 (select count(*) from pg_constraint k where k.connamespace='public'::regnamespace and k.contype='u' and (select attname from pg_attribute where attrelid=k.conrelid and attnum=k.conkey[1])='owner_id') unique_owner_led_constraints,
 (select count(distinct conrelid) from pg_constraint k where k.connamespace='public'::regnamespace and k.contype='u' and (select attname from pg_attribute where attrelid=k.conrelid and attnum=k.conkey[1])='owner_id') tables_with_owner_led_unique,
 (select count(*) from pg_constraint where connamespace='public'::regnamespace and contype='f') fk_total,
 (select count(*) from pg_constraint where connamespace='public'::regnamespace and contype='f' and array_length(conkey,1)>1) fk_composite,
 (select count(*) from pg_constraint where connamespace='public'::regnamespace and contype='f' and confrelid in (select oid from bt) and conrelid in (select oid from bt)) fk_business_to_business,
 (select count(*) from pg_class where relnamespace='public'::regnamespace and relkind='r' and relrowsecurity) rls_enabled,
 (select count(*) from pg_class where relnamespace='public'::regnamespace and relkind='r' and not relrowsecurity) rls_disabled,
 (select count(*) from pg_proc p where p.pronamespace in ('public'::regnamespace,'private'::regnamespace) and p.prosecdef) secdef_funcs,
 (select count(*) from pg_proc p where p.pronamespace in ('public'::regnamespace,'private'::regnamespace) and p.prosecdef and has_function_privilege('anon', p.oid, 'EXECUTE')) secdef_anon_exec,
 (select count(*) from pg_proc p where p.pronamespace in ('public'::regnamespace,'private'::regnamespace) and has_function_privilege('anon', p.oid, 'EXECUTE')) all_anon_exec,
 (select count(*) from information_schema.role_table_grants where table_schema='public' and table_name='studio_rpc_idempotency' and grantee='anon' and privilege_type='SELECT') idem_anon_select,
 (select count(*) from storage.buckets) buckets, (select count(*) from storage.objects) objects,
 (select count(*) from pg_policies where schemaname='storage') storage_policies,
 (select count(*) from pg_policies where schemaname='public') public_policies;
