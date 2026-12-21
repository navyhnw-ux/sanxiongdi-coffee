-- These are observations of a signed entitlement, never proof of a cash settlement.
create table private.nowpay_checks (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid not null references public.studios(id),
  buyer uuid not null references auth.users(id),
  plan text not null references private.studio_plans(code),
  product text not null,
  state text not null check(state in ('pending','activated','renewed','review')),
  starts_at timestamptz,
  ends_at timestamptz,
  recorded_at timestamptz not null default statement_timestamp(),
  unique nulls not distinct (buyer,product,studio_id,state,ends_at)
);
create index nowpay_studio_history on private.nowpay_checks(studio_id,recorded_at desc);
create unique index nowpay_product_binding on private.nowpay_checks(buyer,product) where state='pending';
create table private.studio_feedback (
  id uuid primary key, studio_id uuid not null references public.studios(id),
  author uuid not null references auth.users(id), message text not null check(length(message) between 1 and 1000),
  created_at timestamptz not null default now(), resolved_at timestamptz
);
create index feedback_by_author on private.studio_feedback(author,created_at desc);
alter table private.nowpay_checks enable row level security;
alter table private.studio_feedback enable row level security;
revoke all on private.nowpay_checks,private.studio_feedback from public,anon,authenticated,service_role;
alter table private.studio_membership_config add column feedback_open boolean not null default true;

-- Only a trusted backend may report a verified consult. The Edge worker is
-- disabled unless its own scoped attestation key is configured.
create function public.record_nowpay_consult_v12(p_studio uuid,p_buyer uuid,p_product text,
  p_decision text,p_start timestamptz,p_end timestamptz)
returns text language plpgsql security definer set search_path='' as $$
declare
  v_plan text:=case p_product
    when 'DIRECT_2db4bf32905d3966b16819e71e2c9214' then 'lite'
    when 'DIRECT_481e6f54850f3b9a8ac36e5cafb2aefc' then 'professional'
    when 'DIRECT_2f4c7563ec333a4bb5e299cf9098af98' then 'business' end;
  v_binding private.nowpay_checks%rowtype;
  v_previous private.nowpay_checks%rowtype;
  v_grant private.studio_access_grants%rowtype;
  v_state text:='review'; v_id uuid;
begin
  if v_plan is null or p_decision is null or p_decision not in ('active','purchase_required','denied')
    or (p_decision='active' and (p_start is null or p_end is null or not isfinite(p_start) or not isfinite(p_end)
      or p_start>statement_timestamp() or p_end<=statement_timestamp()))
    or (p_decision<>'active' and (p_start is not null or p_end is not null)) then
    raise exception 'INVALID_CONSULT' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_buyer::text||p_product,1));
  perform 1 from public.studios where id=p_studio and archived_at is null and suspended_at is null for update;
  if not found or not private.identity_enabled(p_buyer) then raise exception 'FORBIDDEN' using errcode='42501'; end if;
  perform 1 from public.studio_members where studio_id=p_studio and user_id=p_buyer and status='active' and role='owner' for share;
  if not found then raise exception 'FORBIDDEN' using errcode='42501'; end if;
  select * into v_binding from private.nowpay_checks where buyer=p_buyer and product=p_product and state='pending';
  select * into v_previous from private.nowpay_checks where buyer=p_buyer and product=p_product
    and state in ('activated','renewed') order by ends_at desc limit 1;
  select * into v_grant from private.studio_access_grants where studio_id=p_studio and source='subscription' for update;
  if v_binding.id is null and p_decision='purchase_required' then
    v_state:='pending';
  elsif v_binding.studio_id=p_studio then
    if p_decision='purchase_required' and (v_previous.ends_at is null or v_previous.ends_at<=statement_timestamp()) then return 'pending'; end if;
    if p_decision='active' and p_start>=date_trunc('second',v_binding.recorded_at) then
      if v_previous.ends_at=p_end and v_previous.starts_at=p_start then return 'duplicate'; end if;
      if v_grant.studio_id is null and v_previous.id is null then
        v_state:='activated';
      elsif v_grant.plan=v_plan and v_grant.revoked_at is null and v_grant.ends_at=v_previous.ends_at
          and v_previous.studio_id=p_studio and p_end>v_previous.ends_at then
        v_state:='renewed';
      end if;
    end if;
  end if;
  insert into private.nowpay_checks(studio_id,buyer,plan,product,state,starts_at,ends_at)
    values(p_studio,p_buyer,v_plan,p_product,v_state,p_start,p_end)
    on conflict do nothing returning id into v_id;
  if v_id is null then return v_state; end if;
  if v_state in ('activated','renewed') then
    insert into private.studio_access_grants(studio_id,source,plan,ends_at)
      values(p_studio,'subscription',v_plan,p_end)
      on conflict(studio_id,source) do update set ends_at=excluded.ends_at;
  end if;
  insert into private.identity_audit(actor_id,action,studio_id,entity_id)
    values(p_buyer,'nowpay.'||v_state,p_studio,v_id);
  return v_state;
end $$;
revoke all on function public.record_nowpay_consult_v12(uuid,uuid,text,text,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.record_nowpay_consult_v12(uuid,uuid,text,text,timestamptz,timestamptz) to service_role;

create function public.commercial_operations_v12(p_action text,p_studio uuid default null,p_id uuid default null,p_message text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=private.assert_studio_identity_v3(); v_open boolean; v_admin boolean:=false;
begin
  select feedback_open into v_open from private.studio_membership_config;
  if p_action in ('workspace','feedback') then
    if not private.is_studio_member(p_studio) then raise exception 'FORBIDDEN' using errcode='42501'; end if;
    if p_action='feedback' then
      if not v_open or p_id is null or p_message is null or length(btrim(p_message)) not between 1 and 1000 then
        raise exception 'FEEDBACK_UNAVAILABLE' using errcode='22023';
      end if;
      perform pg_advisory_xact_lock(hashtextextended(actor::text,2));
      if exists(select from private.studio_feedback where id=p_id and studio_id=p_studio and author=actor and message=btrim(p_message)) then
        return '{"received":true}';
      end if;
      if (select count(*) from private.studio_feedback where author=actor and created_at>now()-interval '1 hour')>=5 then
        raise exception 'RATE_LIMIT' using errcode='23514';
      end if;
      insert into private.studio_feedback(id,studio_id,author,message) values(p_id,p_studio,actor,btrim(p_message));
      return '{"received":true}';
    end if;
    if not private.has_studio_role(p_studio,array['owner']) then
      return jsonb_build_object('feedbackOpen',v_open,'checks','[]'::jsonb);
    end if;
  else
    if not public.platform_access_v2() then raise exception 'FORBIDDEN' using errcode='42501'; end if;
    v_admin:=true;
    if p_action='resolve' then
      update private.studio_feedback set resolved_at=now() where id=p_id and resolved_at is null;
      if not found then raise exception 'NOT_FOUND' using errcode='P0002'; end if;
    elsif p_action in ('open_feedback','close_feedback') then
      v_open:=p_action='open_feedback';
      update private.studio_membership_config set feedback_open=v_open;
    elsif p_action is distinct from 'overview' then raise exception 'INVALID_INPUT' using errcode='22023'; end if;
    insert into private.identity_audit(actor_id,action,entity_id) values(actor,'operations.'||p_action,p_id);
  end if;
  return jsonb_build_object('feedbackOpen',v_open,'checks',coalesce((select jsonb_agg(x) from (
    select c.id,c.studio_id,c.plan,c.state,c.recorded_at,c.ends_at from private.nowpay_checks c
    where v_admin or (c.studio_id=p_studio and c.buyer=actor)
    order by (v_admin and c.state='review') desc,c.recorded_at desc limit 50) x),'[]'::jsonb),
    'feedback',case when v_admin then coalesce((select jsonb_agg(f) from (
      select id,studio_id,message,created_at from private.studio_feedback where resolved_at is null
      order by created_at limit 50) f),'[]'::jsonb) end);
end $$;
revoke all on function public.commercial_operations_v12(text,uuid,uuid,text) from public,anon;
grant execute on function public.commercial_operations_v12(text,uuid,uuid,text) to authenticated;
