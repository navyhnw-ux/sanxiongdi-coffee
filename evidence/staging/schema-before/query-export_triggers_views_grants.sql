select 'trigger' kind, tgrelid::regclass::text obj, tgname name, pg_get_triggerdef(t.oid) def from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where not t.tgisinternal and (n.nspname in ('public','private') or (n.nspname='auth' and c.relname='users'))
union all select 'event_trigger', evtevent, evtname, evtfoid::regproc::text||' tags='||coalesce(evttags::text,'') from pg_event_trigger
union all select 'view', c.relname, coalesce(c.reloptions::text,''), pg_get_viewdef(c.oid) from pg_class c where c.relnamespace='public'::regnamespace and c.relkind in ('v','m')
union all select 'rls', relname, 'rls='||relrowsecurity||' force='||relforcerowsecurity, '' from pg_class where relnamespace='public'::regnamespace and relkind='r'
union all select 'schema_acl', nspname, coalesce(nspacl::text,''), '' from pg_namespace where nspname in ('public','private')
union all select 'storage_bucket', id, public::text, coalesce(allowed_mime_types::text,'') from storage.buckets
union all select 'storage_counts', 'objects', (select count(*)::text from storage.objects), 'storage_policies='||(select count(*) from pg_policies where schemaname='storage')
order by 1,2,3
