-- Bound shared work for anonymous routes across all Edge Function instances.
create table public.mp_public_rate_windows (
  action text primary key check (action in ('trace_lookup', 'wechat_code_exchange')),
  window_start timestamptz not null,
  hits integer not null check (hits > 0)
);
alter table public.mp_public_rate_windows enable row level security;
revoke all on public.mp_public_rate_windows from public, anon, authenticated;
grant select, insert, update on public.mp_public_rate_windows to service_role;

create function public.mp_claim_public_rate_slot(p_action text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  requested_at timestamptz := clock_timestamp();
  slot_start timestamptz := date_bin(interval '1 minute', requested_at, timestamptz '2000-01-01 00:00:00+00');
  max_hits integer := case p_action when 'trace_lookup' then 600 when 'wechat_code_exchange' then 60 end;
  applied integer;
begin
  if max_hits is null then raise exception 'INVALID_INPUT' using errcode='P0001'; end if;

  insert into public.mp_public_rate_windows as counter(action,window_start,hits)
    values (p_action,slot_start,1)
  on conflict (action) do update
    set window_start=excluded.window_start,
        hits=case when counter.window_start<excluded.window_start then 1 else counter.hits+1 end
  where counter.window_start<excluded.window_start
     or (counter.window_start=excluded.window_start and counter.hits<max_hits)
  returning hits into applied;

  return jsonb_build_object(
    'allowed', applied is not null,
    'retryAfter', greatest(1,ceil(extract(epoch from slot_start+interval '1 minute'-clock_timestamp()))::integer)
  );
end;
$$;

revoke all on function public.mp_claim_public_rate_slot(text) from public, anon, authenticated;
grant execute on function public.mp_claim_public_rate_slot(text) to service_role;
