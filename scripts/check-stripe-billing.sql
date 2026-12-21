-- Real PostgreSQL permissions and transactions with synthetic Stripe observations.
begin;
do $$
declare
  u uuid:=gen_random_uuid(); other_user uuid:=gen_random_uuid();
  a uuid:=gen_random_uuid(); other_studio uuid:=gen_random_uuid();
  binding jsonb; report jsonb; payload jsonb; start_at timestamptz:=statement_timestamp();
  paid_until timestamptz:=start_at+interval '1 month';
begin
  insert into auth.users(id,email,email_confirmed_at) values (u,u::text||'@example.invalid',now()),
    (other_user,other_user::text||'@example.invalid',now());
  insert into public.studios(id,name,created_by,data_owner_id)
    values(a,'Stripe tester',u,u),(other_studio,'Separate',other_user,other_user);
  insert into public.studio_members(studio_id,user_id,role)
    values(a,u,'owner'),(other_studio,other_user,'owner');
  set local role authenticated;
  begin
    perform public.stripe_billing_v12('begin',a,u,'{"priceId":"price_Fixture"}');
    raise exception 'Authenticated role called relay RPC';
  exception when insufficient_privilege then null; end;
  reset role;
  set local role service_role;
  begin
    perform public.stripe_billing_v12('begin',other_studio,u,'{"priceId":"price_Fixture"}');
    raise exception 'Cross studio checkout accepted';
  exception when insufficient_privilege then null; end;
  binding:=public.stripe_billing_v12('begin',a,u,'{"priceId":"price_Fixture"}');
  if binding<>public.stripe_billing_v12('begin',a,u,'{"priceId":"price_Fixture"}') then raise exception 'Checkout replay'; end if;
  begin
    perform public.stripe_billing_v12('begin',a,u,'{"priceId":"price_Different"}');
    raise exception 'Different open checkout allowed';
  exception when check_violation then null; end;
  begin
    perform public.record_nowpay_consult_v12(a,u,'DIRECT_2db4bf32905d3966b16819e71e2c9214','purchase_required',null,null);
    raise exception 'Dual provider purchase allowed';
  exception when check_violation then null; end;
  perform public.stripe_billing_v12('customer',a,u,jsonb_build_object('customerId','cus_Fixture','checkoutId',binding->>'checkout_id'));
  payload:=jsonb_build_object('customerId','cus_Fixture','checkoutId',binding->>'checkout_id',
    'priceId','price_Fixture','subscriptionId','sub_Fixture','invoiceId','in_Fixture','status','pending',
    'plan','professional','eventType','checkout.session.completed','eventId','evt_Pending','observedAt',start_at,'renews',true);
  report:=public.stripe_billing_v12('event',a,u,payload);
  if report->>'outcome'<>'pending' then raise exception 'Unexpected pending %',report; end if;
  reset role;
  if exists(select from private.studio_access_grants where studio_id=a) then raise exception 'Pending grant'; end if;
  set local role service_role;
  payload:=payload||jsonb_build_object('status','paid','eventType','invoice.paid','eventId','evt_Paid',
    'amountPaid',9900,'currency','cny','endsAt',paid_until,'observedAt',start_at+interval '1 second');
  if public.stripe_billing_v12('event',a,u,payload||'{"customerId":"cus_Other"}')->>'outcome'<>'unbound' then raise exception 'Wrong customer'; end if;
  if public.stripe_billing_v12('event',a,u,payload)->>'outcome'<>'paid' then raise exception 'Paid grant failed'; end if;
  if public.stripe_billing_v12('event',a,u,payload)->>'outcome'<>'duplicate' then raise exception 'Duplicate not detected'; end if;
  if public.stripe_billing_v12('event',a,u,payload||jsonb_build_object('eventId','evt_Old','status','ended','observedAt',start_at))->>'outcome'
    <>'stale' then raise exception 'Out-of-order snapshot changed status'; end if;
  payload:=payload||jsonb_build_object('eventId','evt_Renewal','invoiceId','in_Next','observedAt',start_at+interval '2 seconds',
    'endsAt',paid_until+interval '1 month');
  if public.stripe_billing_v12('event',a,u,payload)->>'outcome'<>'paid' then raise exception 'Renewal failed'; end if;
  reset role;
  if not exists(select from private.studio_access_grants where studio_id=a and plan='professional' and ends_at=paid_until+interval '1 month') then
    raise exception 'Incorrect renewal expiry';
  end if;
  set local role service_role;
  if public.stripe_billing_v12('event',a,u,payload||jsonb_build_object('eventId','evt_Refund','status','reversed',
    'observedAt',start_at+interval '3 seconds','eventType','charge.refunded'))->>'outcome'<>'reversed' then raise exception 'Refund not recorded'; end if;
  reset role;
  if (select status from private.studio_membership_effective(a))<>'expired' then raise exception 'Refund did not expire entitlement'; end if;
  raise notice 'PASS Stripe permission, binding, dual-channel exclusion, pending, paid, replay, reordering, renewal and refund';
end $$;
rollback;
