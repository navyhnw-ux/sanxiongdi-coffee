select c.relname tbl, (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', c.relname), false, true, '')))[1]::text::bigint n from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='r'
union all select 'auth.users', (select count(*) from auth.users)
union all select 'auth.identities', (select count(*) from auth.identities)
order by 1
