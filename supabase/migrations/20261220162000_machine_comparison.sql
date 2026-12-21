-- Read-only device-scoped batch index. Never infer phase boundaries from temperature.
create function public.machine_comparison_v12(p_studio_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(d) || jsonb_build_object('batches',(
    select coalesce(jsonb_agg(to_jsonb(recent) order by recent.latest desc, recent.id),'[]')
    from (
      select b.id,b.batch_code,min(t.captured_at) as first_at,max(t.captured_at) as latest,
        (select coalesce(jsonb_agg(jsonb_build_object('type',e.event_type,
          'tSeconds',extract(epoch from e.occurred_at),'source',e.source) order by e.occurred_at),'[]')
          from public.roast_batch_events e where e.studio_id=p_studio_id and e.roast_batch_id=b.id
            and e.event_type in ('charge','yellow','fcs','drop')) as events
      from private.machine_telemetry_samples t
      join public.roast_batches b on b.studio_id=p_studio_id and b.id=t.batch_id
      where t.device_id=d.device_id
      group by b.id order by max(t.captured_at) desc,b.id limit 12
    ) recent
  )) order by d.machine_name,d.device_id),'[]')
  from public.machine_bridge_overview(p_studio_id) d
  where private.has_studio_role(p_studio_id,array['owner','manager','roaster','viewer'])
$$;
revoke all on function public.machine_comparison_v12(uuid) from public,anon;
grant execute on function public.machine_comparison_v12(uuid) to authenticated;

-- The new sales role must not inherit direct access to device archives.
do $$
declare f regprocedure; body text; needle text:='private.is_studio_member(p_studio_id)';
begin
  foreach f in array array['public.machine_bridge_overview(uuid)'::regprocedure,
    'public.machine_bridge_curve(uuid,uuid,text)'::regprocedure,
    'public.machine_bridge_history(uuid,uuid)'::regprocedure] loop
    body:=pg_get_functiondef(f);
    if cardinality(string_to_array(body,needle))<>2 then raise exception 'DEVICE_CONTRACT_DRIFT'; end if;
    execute replace(body,needle,'private.has_studio_role(p_studio_id,array[''owner'',''manager'',''roaster'',''viewer''])');
  end loop;
end $$;
