# Restore procedure (empty local PostgreSQL 17.12 target)
1. initdb fresh cluster; start on a private port; createdb restore_target
2. psql -v ON_ERROR_STOP=1 -f restore_prelude.sql            (Supabase-compat stubs)
3. for f in schema/0*.sql schema/1*.sql (sorted 01..18 = production order + staging parity): psql -v ON_ERROR_STOP=1 -1 -f $f
4. python3 load_data.py data.json data.sql && psql -v ON_ERROR_STOP=1 -1 -f data.sql   (triggers/FK disabled via session_replication_role=replica, as pg_dump does)
5. psql -f verify_counts.sql -> compare with source_counts.json
