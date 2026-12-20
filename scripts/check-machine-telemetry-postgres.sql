\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email,email_confirmed_at) values
  ('90000000-0000-4000-8000-000000000001','bridge-device@example.invalid',now()),
  ('90000000-0000-4000-8000-000000000002','bridge-other@example.invalid',now()),
  ('90000000-0000-4000-8000-000000000003','bridge-owner@example.invalid',now()),
  ('90000000-0000-4000-8000-000000000004','bridge-pairing@example.invalid',now());
update auth.users set raw_app_meta_data=jsonb_build_object('machine_studio_id','91000000-0000-4000-8000-000000000001')
  where id in ('90000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000004');
insert into public.studios(id,name,created_by,data_owner_id) values
  ('91000000-0000-4000-8000-000000000001','Adapter test A','90000000-0000-4000-8000-000000000003','90000000-0000-4000-8000-000000000003'),
  ('91000000-0000-4000-8000-000000000002','Adapter test B','90000000-0000-4000-8000-000000000002','90000000-0000-4000-8000-000000000002');
insert into public.studio_members(studio_id,user_id,role,status)
  values ('91000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000003','owner','active');
insert into public.roaster_machines(id,owner_id,studio_id,name)
  values ('telemetry-machine','90000000-0000-4000-8000-000000000003','91000000-0000-4000-8000-000000000001','Peak1 fixture');
insert into public.roast_batches(id,owner_id,studio_id,batch_code,status,machine_id)
  values ('telemetry-batch','90000000-0000-4000-8000-000000000003','91000000-0000-4000-8000-000000000001','TELEMETRY-1','planned','telemetry-machine');
insert into private.machine_bridge_bindings(device_id,user_id,studio_id,machine_id,brand)
  values ('92000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000001','telemetry-machine','HB');
insert into auth.sessions(id,user_id) select id,id from auth.users where id::text like '90000000-%';
create function pg_temp.bridge_actor(p_id uuid) returns void language sql as $$
  select set_config('request.jwt.claims',jsonb_build_object('sub',p_id,'session_id',p_id)::text,true)::text
$$;
grant execute on function pg_temp.bridge_actor(uuid) to authenticated;
set local role authenticated;
select pg_temp.bridge_actor('90000000-0000-4000-8000-000000000001');
do $$
declare
  device uuid := '92000000-0000-4000-8000-000000000001';
  stream uuid := '93000000-0000-4000-8000-000000000001';
  point jsonb := '[{"sequence":7,"capturedAt":"2026-12-01T00:00:00Z","readings":{"BT":173,"RoR":9,"Power":48}}]';
begin
  if public.machine_bridge_ingest(device,null,null,'[]')->>'acknowledged' <> '0' then raise exception 'heartbeat'; end if;
  if public.machine_bridge_ingest(device,stream,'telemetry-batch',point)->>'inserted' <> '1' then raise exception 'insert'; end if;
  if public.machine_bridge_ingest(device,stream,'telemetry-batch',point)->>'inserted' <> '0' then raise exception 'replay'; end if;
  begin
    perform public.machine_bridge_ingest(device,stream,'telemetry-batch',jsonb_set(point,'{0,readings,BT}','174'));
    raise exception 'conflicting replay accepted';
  exception when unique_violation then null;
  end;
  begin
    perform public.machine_bridge_ingest(device,stream,'other-batch',point);
    raise exception 'unbound batch accepted';
  exception when insufficient_privilege then null;
  end;
  perform pg_temp.bridge_actor('90000000-0000-4000-8000-000000000002');
  begin
    perform public.machine_bridge_ingest(device,null,null,'[]');
    raise exception 'wrong principal accepted';
  exception when insufficient_privilege then null;
  end;
  if exists(select from public.machine_bridge_overview('91000000-0000-4000-8000-000000000001')) then
    raise exception 'cross-studio visibility';
  end if;
  if to_regprocedure('public.machine_comparison_v12(uuid)') is not null then
    if public.machine_comparison_v12('91000000-0000-4000-8000-000000000001') <> '[]'::jsonb then
      raise exception 'cross-studio comparison';
    end if;
  end if;
  if exists(select from public.machine_bridge_curve('91000000-0000-4000-8000-000000000001',device,'telemetry-batch')) then
    raise exception 'cross-studio archive visibility';
  end if;
  perform pg_temp.bridge_actor('90000000-0000-4000-8000-000000000003');
  if to_regprocedure('public.machine_comparison_v12(uuid)') is not null then
    if public.machine_comparison_v12('91000000-0000-4000-8000-000000000001')#>>'{0,batches,0,batch_code}' is distinct from 'TELEMETRY-1' then
      raise exception 'authorized comparison missing';
    end if;
  end if;
  if public.machine_bridge_register('91000000-0000-4000-8000-000000000001','telemetry-machine',
      '90000000-0000-4000-8000-000000000004','HB') is null then
    raise exception 'owner enrollment failed';
  end if;
  begin
    perform public.machine_bridge_register('91000000-0000-4000-8000-000000000001','telemetry-machine',
      '90000000-0000-4000-8000-000000000002','HB');
    raise exception 'unprovisioned user enrolled';
  exception when insufficient_privilege then null;
  end;
  if (select count(*) from public.machine_bridge_curve('91000000-0000-4000-8000-000000000001',device,'telemetry-batch')) <> 1 then
    raise exception 'archive missing or replayed twice';
  end if;
  if not exists(select from public.machine_bridge_overview('91000000-0000-4000-8000-000000000001') where readings->>'BT'='173' and last_seen_at is not null) then
    raise exception 'missing authorized overview';
  end if;
end $$;
\if :{?connection_history}
reset role;
update private.machine_bridge_bindings
set last_seen_at=now()-interval '2 minutes'
where device_id='92000000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.bridge_actor('90000000-0000-4000-8000-000000000001');
select public.machine_bridge_ingest('92000000-0000-4000-8000-000000000001',null,null,'[]');
reset role;
update private.machine_bridge_bindings
set disabled_at=now() where device_id='92000000-0000-4000-8000-000000000001';
set local role authenticated;
do $$
declare
  owner_studio uuid := '91000000-0000-4000-8000-000000000001';
  device uuid := '92000000-0000-4000-8000-000000000001';
begin
  perform pg_temp.bridge_actor('90000000-0000-4000-8000-000000000002');
  if exists(select from public.machine_bridge_history(owner_studio,device)) then
    raise exception 'cross-studio history visible';
  end if;
  perform pg_temp.bridge_actor('90000000-0000-4000-8000-000000000003');
  if array(select event from public.machine_bridge_history(owner_studio,device))
     <> array['disabled','resumed','first_seen','registered'] then
    raise exception 'unexpected history or repeated heartbeat logged';
  end if;
end $$;
\endif
rollback;
