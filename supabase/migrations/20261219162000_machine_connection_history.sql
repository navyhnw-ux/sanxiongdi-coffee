create table private.machine_connection_events (
  id bigint generated always as identity primary key,
  device_id uuid not null references private.machine_bridge_bindings(device_id) on delete cascade,
  event text not null check (event in ('registered','first_seen','resumed','disabled','enabled')),
  occurred_at timestamptz not null
);
create index machine_connection_events_recent on private.machine_connection_events(device_id,id desc);
alter table private.machine_connection_events enable row level security;
revoke all on private.machine_connection_events from public, anon, authenticated;

create function private.record_machine_connection_event()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  event_kind text;
  event_time timestamptz := statement_timestamp();
begin
  if tg_op = 'INSERT' then
    event_kind := 'registered';
  elsif old.disabled_at is distinct from new.disabled_at then
    event_kind := case when new.disabled_at is null then 'enabled' else 'disabled' end;
  elsif new.last_seen_at is distinct from old.last_seen_at and new.last_seen_at is not null then
    event_time := new.last_seen_at;
    if old.last_seen_at is null then
      event_kind := 'first_seen';
    elsif new.last_seen_at >= old.last_seen_at + interval '90 seconds' then
      event_kind := 'resumed';
    end if;
  end if;
  if event_kind is not null then
    insert into private.machine_connection_events(device_id,event,occurred_at)
      values (new.device_id,event_kind,event_time);
  end if;
  return null;
end $$;
revoke all on function private.record_machine_connection_event() from public, anon, authenticated;
create trigger machine_connection_events_on_binding
after insert or update of last_seen_at, disabled_at on private.machine_bridge_bindings
for each row execute function private.record_machine_connection_event();

create function public.machine_bridge_history(p_studio_id uuid,p_device_id uuid)
returns table(event text, occurred_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select e.event,e.occurred_at
  from private.machine_connection_events e
  join private.machine_bridge_bindings d on d.device_id=e.device_id
  join public.roaster_machines m on m.id=d.machine_id and m.studio_id=d.studio_id
  where e.device_id=p_device_id and d.studio_id=p_studio_id and private.is_studio_member(p_studio_id)
  order by e.id desc
  limit 20
$$;
revoke all on function public.machine_bridge_history(uuid,uuid) from public, anon;
grant execute on function public.machine_bridge_history(uuid,uuid) to authenticated;
