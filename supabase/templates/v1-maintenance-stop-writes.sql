-- Operational guard for a maintenance window. Not a schema migration.
begin;
set local lock_timeout = '4s';

create function private.v1_maintenance_guard_writes()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- The deployment operator explicitly opts in for migration transactions.
  -- PostgREST's session_user remains authenticator, including for definer RPCs.
  if session_user = 'postgres'
     and current_setting('tbcoffee.maintenance_migrations', true) = 'on' then
    return null;
  end if;
  raise exception 'Coffee OS maintenance: business writes are temporarily paused'
    using errcode = '55000';
end;
$$;

do $$
declare
  table_name regclass;
begin
  for table_name in
    select c.oid::regclass from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public', 'private') and c.relkind in ('r', 'p')
      and not c.relispartition
    order by n.nspname, c.relname
  loop
    execute format(
      'create trigger tbcoffee_v1_maintenance_write_guard before insert or update or delete or truncate on %s for each statement execute function private.v1_maintenance_guard_writes()',
      table_name
    );
    execute format('alter table %s enable always trigger tbcoffee_v1_maintenance_write_guard', table_name);
  end loop;
end;
$$;

revoke execute on function private.v1_maintenance_guard_writes() from public;
commit;
