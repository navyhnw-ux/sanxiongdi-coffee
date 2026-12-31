-- A dedicated Auth principal is provisioned per physical bridge.
create table private.machine_bridge_bindings (
  device_id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  studio_id uuid not null references public.studios(id),
  machine_id text not null references public.roaster_machines(id),
  brand text not null check (char_length(brand) between 1 and 80),
  disabled_at timestamptz,
  last_seen_at timestamptz
);
create table private.machine_telemetry_samples (
  device_id uuid not null references private.machine_bridge_bindings(device_id),
  stream_id uuid not null,
  sequence integer not null check (sequence >= 0),
  batch_id text not null references public.roast_batches(id),
  captured_at timestamptz not null,
  readings jsonb not null,
  primary key(device_id, stream_id, sequence)
);
create index machine_telemetry_batch_time on private.machine_telemetry_samples(batch_id, captured_at desc);
alter table private.machine_bridge_bindings enable row level security;
alter table private.machine_telemetry_samples enable row level security;
revoke all on private.machine_bridge_bindings, private.machine_telemetry_samples from public, anon, authenticated;

create function public.machine_bridge_ingest(p_device_id uuid, p_stream_id uuid, p_batch_id text, p_samples jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  binding private.machine_bridge_bindings%rowtype;
  sample jsonb;
  sample_sequence integer;
  captured timestamptz;
  existing private.machine_telemetry_samples%rowtype;
  inserted integer := 0;
begin
  select d.* into binding from private.machine_bridge_bindings d
  join public.studios s on s.id=d.studio_id
  join public.roaster_machines m on m.id=d.machine_id and m.studio_id=d.studio_id
  join auth.users u on u.id=d.user_id and u.raw_app_meta_data->>'machine_studio_id'=d.studio_id::text
  where d.device_id=p_device_id and d.user_id=auth.uid() and d.disabled_at is null
    and s.archived_at is null and s.suspended_at is null
    and private.identity_enabled(auth.uid())
  for update of d;
  if not found then raise exception 'DEVICE_ACCESS_DENIED' using errcode='42501'; end if;
  if p_samples is null or jsonb_typeof(p_samples) <> 'array' or octet_length(p_samples::text) > 131072 then
    raise exception 'INVALID_SAMPLES' using errcode='22023';
  end if;
  if jsonb_array_length(p_samples)>200 then raise exception 'INVALID_SAMPLES' using errcode='22023'; end if;
  if jsonb_array_length(p_samples)>0 then
    if p_stream_id is null or not exists (
      select from public.roast_batches b where b.id=p_batch_id and b.studio_id=binding.studio_id
        and b.machine_id=binding.machine_id
    ) then raise exception 'BATCH_ACCESS_DENIED' using errcode='42501'; end if;
    for sample in select value from jsonb_array_elements(p_samples) loop
      if jsonb_typeof(sample) <> 'object'
        or coalesce(jsonb_typeof(sample->'sequence'),'') <> 'number'
        or not coalesce((sample->>'sequence') ~ '^[0-9]{1,10}$',false)
        or coalesce(jsonb_typeof(sample->'readings'),'') <> 'object'
        or coalesce(jsonb_typeof(sample->'capturedAt'),'') <> 'string'
        or (sample->'readings') = '{}'::jsonb
        or exists(select from jsonb_each(sample->'readings') f
          where f.key !~ '^[A-Za-z][A-Za-z0-9_]{0,30}$'
            or jsonb_typeof(f.value)<>'number')
      then raise exception 'INVALID_SAMPLE' using errcode='22023'; end if;

      sample_sequence := (sample->>'sequence')::integer;
      captured := (sample->>'capturedAt')::timestamptz;
      if not isfinite(captured) or captured > now() + interval '5 minutes' then
        raise exception 'INVALID_SAMPLE_TIMESTAMP' using errcode='22023';
      end if;
      select * into existing from private.machine_telemetry_samples
      where device_id=p_device_id and stream_id=p_stream_id and sequence=sample_sequence;
      if found then
        if (existing.batch_id,existing.captured_at,existing.readings)
            is distinct from (p_batch_id,captured,sample->'readings') then
          raise exception 'SAMPLE_REPLAY_CONFLICT' using errcode='23505';
        end if;
      else
        insert into private.machine_telemetry_samples values
          (p_device_id,p_stream_id,sample_sequence,p_batch_id,captured,sample->'readings');
        inserted := inserted + 1;
      end if;
    end loop;
  end if;
  update private.machine_bridge_bindings set last_seen_at=now() where device_id=p_device_id;
  return jsonb_build_object('inserted',inserted,'acknowledged',jsonb_array_length(p_samples));
end $$;
revoke all on function public.machine_bridge_ingest(uuid,uuid,text,jsonb) from public, anon;
grant execute on function public.machine_bridge_ingest(uuid,uuid,text,jsonb) to authenticated;

create index machine_telemetry_device_time on private.machine_telemetry_samples(device_id, captured_at desc);

create function public.machine_bridge_overview(p_studio_id uuid)
returns table(device_id uuid, machine_name text, brand text, last_seen_at timestamptz,
  batch_id text, captured_at timestamptz, readings jsonb, online boolean)
language sql stable security definer set search_path = '' as $$
  select d.device_id,m.name,d.brand,d.last_seen_at,s.batch_id,s.captured_at,s.readings,coalesce(d.last_seen_at > now() - interval '90 seconds',false)
  from private.machine_bridge_bindings d
  join public.roaster_machines m on m.id=d.machine_id and m.studio_id=d.studio_id
  left join lateral (
    select t.batch_id,t.captured_at,t.readings
    from private.machine_telemetry_samples t
    where t.device_id=d.device_id
    order by t.captured_at desc,t.stream_id,t.sequence desc
    limit 1
  ) s on true
  where d.studio_id=p_studio_id and d.disabled_at is null
    and private.is_studio_member(p_studio_id)
  order by m.name,d.device_id
$$;
revoke all on function public.machine_bridge_overview(uuid) from public, anon;
grant execute on function public.machine_bridge_overview(uuid) to authenticated;

create function public.machine_bridge_curve(p_studio_id uuid, p_device_id uuid, p_batch_id text)
returns table(stream_id uuid, sequence integer, captured_at timestamptz, readings jsonb)
language sql stable security definer set search_path = '' as $$
  select t.stream_id,t.sequence,t.captured_at,t.readings
  from private.machine_telemetry_samples t
  join private.machine_bridge_bindings d on d.device_id=t.device_id
  join public.roast_batches b on b.id=t.batch_id and b.studio_id=d.studio_id
  where d.studio_id=p_studio_id and d.device_id=p_device_id and t.batch_id=p_batch_id
    and private.is_studio_member(p_studio_id)
  order by t.captured_at desc,t.stream_id,t.sequence desc
  limit 300
$$;
revoke all on function public.machine_bridge_curve(uuid,uuid,text) from public, anon;
grant execute on function public.machine_bridge_curve(uuid,uuid,text) to authenticated;

create function public.machine_bridge_register(p_studio_id uuid, p_machine_id text, p_device_user uuid, p_brand text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  new_device uuid;
begin
  if not private.has_studio_role(p_studio_id, array['owner']) then
    raise exception 'DEVICE_ACCESS_DENIED' using errcode='42501';
  end if;
  if not exists(select from public.roaster_machines
      where id=p_machine_id and studio_id=p_studio_id)
    or not exists(select from auth.users u where u.id=p_device_user
      and u.raw_app_meta_data->>'machine_studio_id'=p_studio_id::text
      and private.identity_enabled(u.id))
    or exists(select from public.studio_members where user_id=p_device_user)
    or exists(select from private.platform_administrators where user_id=p_device_user)
  then raise exception 'DEVICE_ACCESS_DENIED' using errcode='42501'; end if;

  insert into private.machine_bridge_bindings(user_id,studio_id,machine_id,brand)
    values (p_device_user,p_studio_id,p_machine_id,p_brand)
    returning device_id into new_device;
  return new_device;
end $$;
revoke all on function public.machine_bridge_register(uuid,text,uuid,text) from public, anon;
grant execute on function public.machine_bridge_register(uuid,text,uuid,text) to authenticated;
