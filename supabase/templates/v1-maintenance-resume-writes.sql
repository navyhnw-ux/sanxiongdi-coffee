-- Remove only triggers which call this window's guard.
begin;
set local lock_timeout = '4s';

do $$
declare
  table_name regclass;
begin
  for table_name in
    select tgrelid::regclass from pg_trigger
    where tgfoid = 'private.v1_maintenance_guard_writes()'::regprocedure
      and tgname = 'tbcoffee_v1_maintenance_write_guard'
    order by tgrelid
  loop
    execute format('drop trigger tbcoffee_v1_maintenance_write_guard on %s', table_name);
  end loop;
end;
$$;

drop function private.v1_maintenance_guard_writes();
commit;
