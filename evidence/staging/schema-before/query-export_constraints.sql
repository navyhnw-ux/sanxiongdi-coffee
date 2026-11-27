select conrelid::regclass::text tbl, conname, contype, pg_get_constraintdef(oid) def from pg_constraint where connamespace='public'::regnamespace order by 1,2
