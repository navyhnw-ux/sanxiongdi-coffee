-- Shipped merchandise at order-line prices, before returns, fees and collection.
-- Do not expose order, customer or payment identifiers in this report.
create function public.shipment_margin_v12(p_studio_id uuid, p_month date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  from_ts timestamptz:=p_month::timestamp at time zone 'Asia/Shanghai';
  until_ts timestamptz:=(p_month+interval '1 month') at time zone 'Asia/Shanghai';
  report jsonb;
begin
  perform private.assert_studio_identity_v3();
  if not private.has_studio_role(p_studio_id,array['owner','manager'])
     or not exists(select from private.studio_membership_effective(p_studio_id)
       where status='internal' or (status in ('active','trial') and plan in ('professional','business'))) then
    raise exception 'FORBIDDEN' using errcode='42501';
  end if;
  if p_month is null or not isfinite(p_month) or extract(day from p_month)<>1 then
    raise exception 'MONTH_REQUIRED' using errcode='22023';
  end if;
  with dispatch as (
    select l.finished_lot_id lot_id, l.quantity_bags qty, i.unit_price_minor price,
           s.posted_at sent, 'studio' channel
    from public.shipments s
    join public.shipment_lines l on (l.studio_id,l.shipment_id)=(s.studio_id,s.id)
    join public.orders o on (o.studio_id,o.id)=(s.studio_id,s.order_id)
    join public.order_items i on (i.studio_id,i.order_id,i.id)=(s.studio_id,s.order_id,l.order_item_id)
    where s.studio_id=p_studio_id and s.status='posted' and not s.is_demo and not o.is_demo
      and s.posted_at>=from_ts and s.posted_at<until_ts and i.currency_code='CNY'
    union all
    select l.finished_lot_id,l.quantity_bags,i.unit_price_minor,s.shipped_at,'wechat'
    from public.mp_shipments s
    join public.mp_shipment_lines l on l.shipment_id=s.id
    join public.mp_orders o on (o.studio_id,o.id,o.owner_id)=(s.studio_id,s.order_id,s.owner_id)
    join public.mp_order_items i on (i.order_id,i.id)=(o.id,l.order_item_id)
    where s.studio_id=p_studio_id and s.status in ('shipped','in_transit','delivered','exception')
      and s.shipped_at>=from_ts and s.shipped_at<until_ts and o.currency_code='CNY'
  ), batches as (
    select f.id,f.lot_code,d.channel,max(d.sent) last_sent,sum(d.qty) bags,
      sum(d.qty::numeric*d.price) amount,
      case when f.currency_code='CNY' and f.unit_cost_per_bag_minor>0
        then sum(d.qty::numeric*f.unit_cost_per_bag_minor) end cost
    from dispatch d join public.finished_lots f on f.id=d.lot_id and f.studio_id=p_studio_id
    where not f.is_demo group by f.id,d.channel
  ), totals as (
    select coalesce(sum(bags),0) bags,coalesce(sum(amount),0) amount,
      count(*) filter(where cost is null) incomplete,
      case when count(*)=count(cost) then coalesce(sum(cost),0) end cost from batches
  )
  select jsonb_build_object('studioId',p_studio_id,'bags',bags,'amount',amount::text,
    'cost',cost::text,'margin',(amount-cost)::text,'incomplete',incomplete,
    'rows',coalesce((select jsonb_agg(x order by x.last_sent desc,x.id,x.channel) from
      (select id,lot_code,channel,last_sent,bags,amount::text,cost::text,(amount-cost)::text margin
       from batches order by last_sent desc,id,channel limit 100) x),'[]'::jsonb))
  into report from totals;
  return report;
end $$;
revoke all on function public.shipment_margin_v12(uuid,date) from public,anon;
grant execute on function public.shipment_margin_v12(uuid,date) to authenticated;
