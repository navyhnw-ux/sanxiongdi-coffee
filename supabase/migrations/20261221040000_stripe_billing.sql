-- Stripe writes through an isolated relay. Entitlements still use the existing subscription grant.
create table private.stripe_bindings (
  studio_id uuid primary key references public.studios(id),
  buyer uuid not null references auth.users(id),
  price_id text not null,
  checkout_id uuid not null default gen_random_uuid(),
  checkout_until timestamptz not null,
  customer_id text unique,
  subscription_id text unique,
  invoice_id text,
  observed_at timestamptz,
  applied_until timestamptz,
  status text not null default 'pending',
  renews boolean not null default false
);
create table private.stripe_events (
  id text primary key,
  studio_id uuid not null references private.stripe_bindings(studio_id),
  event_type text not null,
  subscription_id text not null,
  invoice_id text,
  amount_paid integer,
  currency text,
  outcome text not null,
  recorded_at timestamptz not null default now()
);
alter table private.stripe_bindings enable row level security;
alter table private.stripe_events enable row level security;
revoke all on private.stripe_bindings,private.stripe_events from public,anon,authenticated,service_role;

-- Both providers serialize on the studio row. Prevent a delayed Vibe Pay grant from
-- overwriting an in-flight or effective Stripe purchase.
create function private.stripe_protect_subscription() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if exists (select from private.stripe_bindings b where b.studio_id=new.studio_id
      and (b.checkout_until>now() or (b.subscription_id is not null and b.status<>'ended')))
    and new.state in ('pending','activated','renewed') then
    raise exception 'STRIPE_BILLING_CONFLICT' using errcode='23514';
  end if;
  return new;
end $$;
revoke all on function private.stripe_protect_subscription() from public,anon,authenticated;
create trigger stripe_protect_subscription before insert on private.nowpay_checks
  for each row execute function private.stripe_protect_subscription();

create function public.stripe_billing_v12(p_action text,p_studio uuid,p_buyer uuid,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  b private.stripe_bindings%rowtype;
  g private.studio_access_grants%rowtype;
  p_price text:=p_data->>'priceId'; p_customer text:=p_data->>'customerId';
  p_subscription text:=p_data->>'subscriptionId'; p_invoice text:=p_data->>'invoiceId';
  p_end timestamptz:=(p_data->>'endsAt')::timestamptz;
  p_seen timestamptz:=(p_data->>'observedAt')::timestamptz;
  p_plan text:=p_data->>'plan'; p_event text:=p_data->>'eventId';
  p_status text:=p_data->>'status'; result text:='review';
begin
  perform 1 from public.studios s where s.id=p_studio and s.archived_at is null and s.suspended_at is null for update;
  if not found then raise exception 'FORBIDDEN' using errcode='42501'; end if;
  if p_action in ('read','begin','customer') and (
    not private.identity_enabled(p_buyer) or not exists(select from public.studio_members
      where studio_id=p_studio and user_id=p_buyer and role='owner' and status='active')
  ) then raise exception 'FORBIDDEN' using errcode='42501'; end if;
  select * into b from private.stripe_bindings where studio_id=p_studio for update;
  if b.buyer is not null and b.buyer is distinct from p_buyer then
    raise exception 'FORBIDDEN' using errcode='42501';
  end if;
  if p_action='begin' then
    if p_price is null or p_price !~ '^price_[A-Za-z0-9]+$' or (b.subscription_id is not null and b.status<>'ended')
       or exists (select from private.studio_access_grants where studio_id=p_studio
         and ((source='subscription' and (b.applied_until is null or b.applied_until is distinct from ends_at or revoked_at is not null))
           or (revoked_at is null and (ends_at is null or ends_at>now()))))
       or exists (select from private.nowpay_checks where studio_id=p_studio and state='pending') then
      raise exception 'BILLING_CONFLICT' using errcode='23514';
    end if;
    if b.checkout_until>now() and b.price_id<>p_price then
      raise exception 'CHECKOUT_PENDING' using errcode='23514';
    end if;
    if b.studio_id is null or b.checkout_until<=now() then
      insert into private.stripe_bindings(studio_id,buyer,price_id,checkout_until)
        values(p_studio,p_buyer,p_price,now()+interval '60 minutes')
        on conflict(studio_id) do update set price_id=excluded.price_id,checkout_id=gen_random_uuid(),
          checkout_until=excluded.checkout_until,status='pending',observed_at=null,subscription_id=null,invoice_id=null,renews=false
        returning * into b;
    end if;
  elsif p_action='customer' then
    if b.checkout_id::text is distinct from p_data->>'checkoutId' or p_customer is null or
       p_customer !~ '^cus_[A-Za-z0-9]+$' or (b.customer_id is not null and b.customer_id<>p_customer) then
      raise exception 'BILLING_CONFLICT' using errcode='23514';
    end if;
    update private.stripe_bindings set customer_id=p_customer where studio_id=p_studio returning * into b;
  elsif p_action='event' then
    if b.studio_id is null or p_customer is null or b.customer_id is distinct from p_customer
        or b.checkout_id::text is distinct from p_data->>'checkoutId'
        or p_subscription is null or (b.subscription_id is not null and b.subscription_id<>p_subscription) then
      return '{"outcome":"unbound"}';
    end if;
    if exists(select from private.stripe_events where id=p_event) then return '{"outcome":"duplicate"}'; end if;
    select * into g from private.studio_access_grants where studio_id=p_studio and source='subscription' for update;
    if p_seen is null or not isfinite(p_seen)
       or (b.observed_at is not null and p_seen<=b.observed_at) then
      result:='stale';
    elsif b.price_id<>p_price or p_plan is null or p_plan not in ('lite','professional','business')
       or (g.studio_id is not null and (g.ends_at is distinct from b.applied_until or g.revoked_at is not null))
       or not private.identity_enabled(p_buyer)
       or not exists(select from public.studio_members where studio_id=p_studio and user_id=p_buyer and role='owner' and status='active') then
      result:='review';
    elsif p_status='paid' and p_end is not null and isfinite(p_end) and p_end>now() then
      insert into private.studio_access_grants(studio_id,source,plan,ends_at)
        values(p_studio,'subscription',p_plan,p_end)
        on conflict(studio_id,source) do update set plan=excluded.plan,ends_at=excluded.ends_at;
      update private.stripe_bindings set applied_until=p_end where studio_id=p_studio;
      result:='paid';
    elsif p_status in ('ended','reversed') and g.studio_id is not null and g.ends_at=b.applied_until then
      -- Leave an expiration audit trail and do not overwrite manual revocations.
      update private.studio_access_grants set ends_at=least(g.ends_at,now())
        where studio_id=p_studio and source='subscription' returning ends_at into p_end;
      update private.stripe_bindings set applied_until=p_end where studio_id=p_studio;
      result:=p_status;
    elsif p_status in ('pending','failed','ended','reversed') then
      result:=p_status;
    end if;
    if result<>'stale' then
      update private.stripe_bindings set subscription_id=p_subscription,invoice_id=p_invoice,
        observed_at=p_seen,status=result,renews=coalesce((p_data->>'renews')::boolean,false)
        where studio_id=p_studio;
    end if;
    insert into private.stripe_events values(p_event,p_studio,p_data->>'eventType',p_subscription,
      p_invoice,(p_data->>'amountPaid')::integer,p_data->>'currency',result,now());
    return jsonb_build_object('outcome',result);
  elsif p_action='read' then
    return to_jsonb(b) || jsonb_build_object('history', coalesce((
      select jsonb_agg(recent) from (
        select invoice_id,amount_paid,currency,outcome,recorded_at
        from private.stripe_events where studio_id=p_studio and invoice_id is not null
          and event_type in ('invoice.paid','invoice.payment_failed','charge.refunded','charge.dispute.created')
          and outcome not in ('stale','pending')
        order by recorded_at desc limit 20
      ) recent
    ),'[]'::jsonb));
  else
    raise exception 'INVALID_ACTION' using errcode='22023';
  end if;
  return to_jsonb(b);
end $$;
revoke all on function public.stripe_billing_v12(text,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.stripe_billing_v12(text,uuid,uuid,jsonb) to service_role;

create function public.platform_stripe_events_v12()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not public.platform_access_v2() then raise exception 'FORBIDDEN' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(entry) from (
    select id, studio_id, event_type, subscription_id, invoice_id, amount_paid, currency, outcome, recorded_at
    from private.stripe_events
    where event_type in ('invoice.paid','invoice.payment_failed','charge.refunded','charge.dispute.created')
      or outcome='review'
    order by (outcome in ('failed','reversed','review')) desc,recorded_at desc limit 50
  ) entry),'[]'::jsonb);
end $$;
revoke all on function public.platform_stripe_events_v12() from public,anon;
grant execute on function public.platform_stripe_events_v12() to authenticated;
