select tablename, indexname, indexdef from pg_indexes where schemaname='public' order by 1,2
