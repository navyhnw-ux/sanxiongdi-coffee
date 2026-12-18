-- Check new line snapshots inside the order transaction, including mixed baskets.
-- Keep legacy rows readable and allow fulfilment updates unrelated to price.
create function public.mp_require_positive_order_price()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.unit_price_minor is null or new.unit_price_minor <= 0 then
    raise exception 'PRODUCT_UNAVAILABLE';
  end if;
  return new;
end;
$$;
revoke all on function public.mp_require_positive_order_price() from public;
create trigger mp_order_positive_price before insert or update of unit_price_minor
on public.mp_order_items for each row execute function public.mp_require_positive_order_price();
